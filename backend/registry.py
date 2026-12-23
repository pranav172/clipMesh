from __future__ import annotations

import ipaddress
import secrets
import time
import uuid
from dataclasses import dataclass, field
from typing import Optional

from fastapi import WebSocket

from models import (
    DeviceProfile,
    PairingRequest,
    PublicDeviceInfo,
    utc_now_iso,
)


_RFC1918_NETWORKS = (
    ipaddress.ip_network("10.0.0.0/8"),
    ipaddress.ip_network("172.16.0.0/12"),
    ipaddress.ip_network("192.168.0.0/16"),
    ipaddress.ip_network("fc00::/7"),
)


def normalize_network_group(raw_ip: str | None) -> str:
    """Group devices that are likely on the same local network or NAT.

    Loopback (127.0.0.1, ::1), link-local, and RFC1918/ULA private addresses map
    to a shared "local" group so laptop (localhost) and phone (192.168.x.x)
    discover each other immediately during development. Public IPs group by
    exact address.
    """
    if not raw_ip:
        return "local"
    candidate = raw_ip.split(",")[0].strip()
    if candidate.startswith("::ffff:"):
        candidate = candidate[7:]
    if candidate in ("localhost", "testclient", "::1", "127.0.0.1"):
        return "local"
    try:
        ip = ipaddress.ip_address(candidate)
        if ip.is_loopback or ip.is_link_local or any(ip in net for net in _RFC1918_NETWORKS):
            return "local"
        return f"pub:{ip.compressed}"
    except ValueError:
        return "local"


def _generate_pin() -> str:
    return f"{secrets.randbelow(900000) + 100000}"


def _generate_verification_code() -> str:
    return f"{secrets.randbelow(9000) + 1000}"


@dataclass
class ConnectedDevice:
    profile: DeviceProfile
    websocket: WebSocket
    network_group: str
    pair_pin: str
    connected_at: str = field(default_factory=utc_now_iso)
    last_seen: float = field(default_factory=time.monotonic)
    paired_with: set[str] = field(default_factory=set)

    def to_public(self, viewer_id: str | None = None, hint: str = "nearby") -> PublicDeviceInfo:
        return PublicDeviceInfo(
            id=self.profile.id,
            name=self.profile.name,
            os=self.profile.os,
            browser=self.profile.browser,
            device_type=self.profile.device_type,
            avatar_color=self.profile.avatar_color,
            network_hint=hint,  # type: ignore[arg-type]
            paired=(viewer_id in self.paired_with) if viewer_id else False,
            connected_at=self.connected_at,
        )


class DeviceRegistry:
    """In-memory presence, discovery, pairing, and signaling coordinator.

    Designed with a small clean interface so Redis pub/sub can back multi-node
    deployments without changing WebSocket message handlers.
    """

    def __init__(self, stale_timeout_seconds: float = 90.0) -> None:
        self.devices: dict[str, ConnectedDevice] = {}
        self.pin_to_device: dict[str, str] = {}
        self.pending_requests: dict[str, PairingRequest] = {}
        self.stale_timeout_seconds = stale_timeout_seconds

    def _allocate_pin(self) -> str:
        for _ in range(50):
            pin = _generate_pin()
            if pin not in self.pin_to_device:
                return pin
        return f"{secrets.randbelow(900000) + 100000}"

    def register(
        self,
        profile: DeviceProfile,
        websocket: WebSocket,
        client_ip: str | None,
    ) -> ConnectedDevice:
        existing = self.devices.get(profile.id)
        if existing:
            self.pin_to_device.pop(existing.pair_pin, None)

        pin = self._allocate_pin()
        group = normalize_network_group(client_ip)
        entry = ConnectedDevice(
            profile=profile,
            websocket=websocket,
            network_group=group,
            pair_pin=pin,
        )
        self.devices[profile.id] = entry
        self.pin_to_device[pin] = profile.id
        return entry

    def update_profile(self, device_id: str, name: str | None = None, trusted_ids: list[str] | None = None) -> Optional[ConnectedDevice]:
        entry = self.devices.get(device_id)
        if not entry:
            return None
        if name is not None:
            cleaned = name.strip()[:64]
            if cleaned:
                entry.profile.name = cleaned
        if trusted_ids is not None:
            entry.profile.trusted_ids = trusted_ids[:50]
        entry.last_seen = time.monotonic()
        return entry

    def touch(self, device_id: str) -> None:
        entry = self.devices.get(device_id)
        if entry:
            entry.last_seen = time.monotonic()

    def unregister(self, device_id: str, websocket: WebSocket | None = None) -> list[str]:
        """Remove a device and return IDs of peers that were paired with it."""
        entry = self.devices.get(device_id)
        if not entry:
            return []
        if websocket is not None and entry.websocket is not websocket:
            # A newer connection has already replaced this device_id.
            return []

        self.devices.pop(device_id, None)
        self.pin_to_device.pop(entry.pair_pin, None)

        # Clean up pending requests involving this device
        stale_reqs = [
            req_id
            for req_id, req in self.pending_requests.items()
            if req.from_device_id == device_id or req.to_device_id == device_id
        ]
        for req_id in stale_reqs:
            self.pending_requests.pop(req_id, None)

        # Remove bilateral pairing links
        former_peers = list(entry.paired_with)
        for peer_id in former_peers:
            peer = self.devices.get(peer_id)
            if peer:
                peer.paired_with.discard(device_id)
        return former_peers

    def regenerate_pin(self, device_id: str) -> Optional[str]:
        entry = self.devices.get(device_id)
        if not entry:
            return None
        self.pin_to_device.pop(entry.pair_pin, None)
        new_pin = self._allocate_pin()
        entry.pair_pin = new_pin
        self.pin_to_device[new_pin] = device_id
        return new_pin

    def get_visible_devices(self, device_id: str) -> list[PublicDeviceInfo]:
        viewer = self.devices.get(device_id)
        if not viewer:
            return []

        visible: list[PublicDeviceInfo] = []
        viewer_trusted = set(viewer.profile.trusted_ids)
        for other_id, other in self.devices.items():
            if other_id == device_id:
                continue
            same_network = other.network_group == viewer.network_group
            is_paired = other_id in viewer.paired_with
            is_trusted = other_id in viewer_trusted and device_id in set(other.profile.trusted_ids)
            if same_network or is_paired or is_trusted:
                if is_trusted:
                    hint = "trusted"
                elif same_network:
                    hint = "nearby"
                else:
                    hint = "code"
                visible.append(other.to_public(viewer_id=device_id, hint=hint))
        visible.sort(key=lambda d: (not d.paired, d.name.lower()))
        return visible

    def get_group_members(self, network_group: str) -> list[ConnectedDevice]:
        return [d for d in self.devices.values() if d.network_group == network_group]

    def resolve_pin(self, pin: str) -> Optional[ConnectedDevice]:
        cleaned = "".join(ch for ch in pin if ch.isdigit())
        target_id = self.pin_to_device.get(cleaned)
        if not target_id:
            return None
        return self.devices.get(target_id)

    def create_pairing_request(
        self,
        from_device_id: str,
        to_device_id: str,
        via: str = "nearby",
    ) -> Optional[PairingRequest]:
        sender = self.devices.get(from_device_id)
        target = self.devices.get(to_device_id)
        if not sender or not target or from_device_id == to_device_id:
            return None

        # Replace any duplicate pending request between the same pair
        for req_id, existing in list(self.pending_requests.items()):
            if existing.from_device_id == from_device_id and existing.to_device_id == to_device_id:
                self.pending_requests.pop(req_id, None)

        req = PairingRequest(
            request_id=str(uuid.uuid4()),
            from_device_id=from_device_id,
            to_device_id=to_device_id,
            verification_code=_generate_verification_code(),
            via=via,  # type: ignore[arg-type]
            created_at=utc_now_iso(),
        )
        self.pending_requests[req.request_id] = req
        return req

    def accept_pairing(self, request_id: str, acceptor_id: str) -> Optional[tuple[ConnectedDevice, ConnectedDevice, PairingRequest]]:
        req = self.pending_requests.get(request_id)
        if not req or req.to_device_id != acceptor_id:
            return None
        sender = self.devices.get(req.from_device_id)
        target = self.devices.get(req.to_device_id)
        self.pending_requests.pop(request_id, None)
        if not sender or not target:
            return None

        sender.paired_with.add(target.profile.id)
        target.paired_with.add(sender.profile.id)
        return sender, target, req

    def reject_pairing(self, request_id: str, actor_id: str) -> Optional[tuple[Optional[ConnectedDevice], PairingRequest]]:
        req = self.pending_requests.get(request_id)
        if not req or actor_id not in (req.to_device_id, req.from_device_id):
            return None
        self.pending_requests.pop(request_id, None)
        other_id = req.from_device_id if actor_id == req.to_device_id else req.to_device_id
        return self.devices.get(other_id), req

    def unpair(self, device_id: str, peer_id: str) -> tuple[Optional[ConnectedDevice], Optional[ConnectedDevice]]:
        dev = self.devices.get(device_id)
        peer = self.devices.get(peer_id)
        if dev:
            dev.paired_with.discard(peer_id)
        if peer:
            peer.paired_with.discard(device_id)
        return dev, peer

    def are_paired(self, a: str, b: str) -> bool:
        dev_a = self.devices.get(a)
        dev_b = self.devices.get(b)
        if not dev_a or not dev_b:
            return False
        return b in dev_a.paired_with and a in dev_b.paired_with

    def can_auto_pair_trusted(self, device_id: str, peer_id: str) -> bool:
        a = self.devices.get(device_id)
        b = self.devices.get(peer_id)
        if not a or not b:
            return False
        return peer_id in a.profile.trusted_ids and device_id in b.profile.trusted_ids

    def pair_directly(self, a_id: str, b_id: str) -> Optional[tuple[ConnectedDevice, ConnectedDevice]]:
        a = self.devices.get(a_id)
        b = self.devices.get(b_id)
        if not a or not b or a_id == b_id:
            return None
        a.paired_with.add(b_id)
        b.paired_with.add(a_id)
        return a, b

    def pop_stale_devices(self) -> list[tuple[str, ConnectedDevice, list[str]]]:
        now = time.monotonic()
        stale_ids = [
            dev_id
            for dev_id, dev in self.devices.items()
            if (now - dev.last_seen) > self.stale_timeout_seconds
        ]
        removed: list[tuple[str, ConnectedDevice, list[str]]] = []
        for dev_id in stale_ids:
            dev = self.devices.get(dev_id)
            if dev:
                former_peers = self.unregister(dev_id)
                removed.append((dev_id, dev, former_peers))
        return removed
