from __future__ import annotations

import asyncio
import base64
import hashlib
import hmac
import json
import logging
import os
import time
from contextlib import asynccontextmanager
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from pydantic import ValidationError

from models import DeviceProfile, utc_now_iso
from redis_store import RedisCoordinator
from registry import ConnectedDevice, DeviceRegistry

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("clipmesh")

MAX_RELAY_BYTES = 2 * 1024 * 1024  # 2 MB cap for WS fallback; larger files stream P2P over WebRTC
SWEEP_INTERVAL_SECONDS = 25

registry = DeviceRegistry(stale_timeout_seconds=90.0)
coordinator = RedisCoordinator(redis_url=os.getenv("REDIS_URL"))


def build_ice_servers() -> list[dict[str, Any]]:
    """Return STUN + optional TURN server list for WebRTC negotiation.

    Supports either:
    - HMAC-SHA1 time-limited credentials (`TURN_URL` + `TURN_SECRET`) matching coturn REST API
    - Static credentials (`TURN_URL` + `TURN_USERNAME` + `TURN_CREDENTIAL`)
    """
    servers: list[dict[str, Any]] = [
        {"urls": ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302"]},
    ]
    turn_urls_raw = os.getenv("TURN_URL", "").strip()
    if not turn_urls_raw:
        return servers

    urls = [u.strip() for u in turn_urls_raw.split(",") if u.strip()]
    turn_secret = os.getenv("TURN_SECRET", "").strip()
    if turn_secret:
        ttl_seconds = int(os.getenv("TURN_TTL_SECONDS", "3600"))
        expiry = int(time.time()) + ttl_seconds
        username = f"{expiry}:clipmesh"
        digest = hmac.new(
            turn_secret.encode("utf-8"),
            username.encode("utf-8"),
            hashlib.sha1,
        ).digest()
        credential = base64.b64encode(digest).decode("ascii")
        servers.append({"urls": urls, "username": username, "credential": credential})
        return servers

    username = os.getenv("TURN_USERNAME", "").strip()
    credential = os.getenv("TURN_CREDENTIAL", "").strip()
    entry: dict[str, Any] = {"urls": urls}
    if username:
        entry["username"] = username
    if credential:
        entry["credential"] = credential
    servers.append(entry)
    return servers


async def send_json(ws: WebSocket, msg_type: str, payload: dict[str, Any] | None = None) -> bool:
    try:
        await ws.send_text(json.dumps({"type": msg_type, "payload": payload or {}}))
        return True
    except Exception:
        return False


async def send_error(ws: WebSocket, code: str, message: str) -> None:
    await send_json(ws, "error", {"code": code, "message": message})


async def push_presence(device_id: str) -> None:
    entry = registry.devices.get(device_id)
    if not entry:
        return
    devices = [d.model_dump() for d in registry.get_visible_devices(device_id)]
    await send_json(entry.websocket, "devices_updated", {"devices": devices})


async def broadcast_presence_for(device_ids: set[str]) -> None:
    await asyncio.gather(*(push_presence(dev_id) for dev_id in device_ids if dev_id in registry.devices))


def collect_audience(entry: ConnectedDevice, extra_ids: list[str] | None = None) -> set[str]:
    audience = {d.profile.id for d in registry.get_group_members(entry.network_group)}
    audience.update(entry.paired_with)
    if extra_ids:
        audience.update(extra_ids)
    for other_id, other in registry.devices.items():
        if other_id in entry.profile.trusted_ids and entry.profile.id in other.profile.trusted_ids:
            audience.add(other_id)
    return audience


async def handle_remote_redis_event(event: dict[str, Any]) -> None:
    """Deliver cross-instance signaling or presence updates received via Redis Pub/Sub."""
    event_type = event.get("event_type")
    target_id = event.get("target_device_id")
    data = event.get("data") or {}

    if event_type == "direct_message" and isinstance(target_id, str):
        target = registry.devices.get(target_id)
        if target:
            await send_json(target.websocket, str(data.get("msg_type", "")), data.get("payload") or {})
    elif event_type == "presence_group":
        group = data.get("network_group")
        if isinstance(group, str):
            members = {d.profile.id for d in registry.get_group_members(group)}
            await broadcast_presence_for(members)


async def deliver_to_device(device_id: str, msg_type: str, payload: dict[str, Any]) -> bool:
    """Send directly if connected to this instance; otherwise publish via Redis Pub/Sub."""
    target = registry.devices.get(device_id)
    if target:
        return await send_json(target.websocket, msg_type, payload)
    if coordinator.enabled:
        await coordinator.publish_event(
            "direct_message",
            device_id,
            {"msg_type": msg_type, "payload": payload},
        )
        return True
    return False


async def stale_sweeper() -> None:
    while True:
        await asyncio.sleep(SWEEP_INTERVAL_SECONDS)
        removed = registry.pop_stale_devices()
        if removed:
            notify_ids: set[str] = set()
            for dev_id, entry, former_peers in removed:
                logger.info("Removing stale device %s (%s)", dev_id, entry.profile.name)
                await coordinator.remove_device_presence(dev_id, entry.pair_pin, entry.network_group)
                notify_ids.update(collect_audience(entry, former_peers))
                for peer_id in former_peers:
                    await deliver_to_device(peer_id, "peer_disconnected", {"peer_id": dev_id, "reason": "timeout"})
                try:
                    await entry.websocket.close(code=1001, reason="Heartbeat timeout")
                except Exception:
                    pass
            await broadcast_presence_for(notify_ids)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    await coordinator.start(handle_remote_redis_event)
    task = asyncio.create_task(stale_sweeper())
    try:
        yield
    finally:
        task.cancel()
        try:
            await task
        except asyncio.CancelledError:
            pass
        await coordinator.stop()


app = FastAPI(title="ClipMesh Signaling Server", version="1.1.0", lifespan=lifespan)

allowed_origins = os.getenv("ALLOWED_ORIGINS", "*").split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[o.strip() for o in allowed_origins if o.strip()],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def extract_client_ip(websocket: WebSocket) -> str | None:
    forwarded = websocket.headers.get("x-forwarded-for")
    if forwarded:
        return forwarded.split(",")[0].strip()
    real_ip = websocket.headers.get("x-real-ip")
    if real_ip:
        return real_ip.strip()
    if websocket.client:
        return websocket.client.host
    return None


@app.get("/health")
async def health() -> dict[str, Any]:
    return {
        "status": "ok",
        "service": "clipmesh-signaling",
        "version": "1.1.0",
        "online_devices": len(registry.devices),
        "redis_enabled": coordinator.enabled,
        "turn_configured": bool(os.getenv("TURN_URL", "").strip()),
        "timestamp": utc_now_iso(),
    }


@app.get("/api/stats")
async def stats() -> dict[str, Any]:
    return {
        "online_devices": len(registry.devices),
        "pending_requests": len(registry.pending_requests),
        "redis_enabled": coordinator.enabled,
        "turn_configured": bool(os.getenv("TURN_URL", "").strip()),
    }


@app.get("/api/ice-servers")
async def ice_servers() -> dict[str, Any]:
    """Provide STUN & optional TURN servers (with time-limited HMAC creds when TURN_SECRET is set)."""
    return {
        "iceServers": build_ice_servers(),
        "turnConfigured": bool(os.getenv("TURN_URL", "").strip()),
    }


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket) -> None:
    await websocket.accept()
    device_id: str | None = None
    client_ip = extract_client_ip(websocket)

    try:
        while True:
            raw_text = await websocket.receive_text()
            if len(raw_text.encode("utf-8")) > MAX_RELAY_BYTES:
                await send_error(
                    websocket,
                    "payload_too_large",
                    "Message exceeds the 2 MB relay limit. Open a direct P2P channel for larger files.",
                )
                continue

            try:
                envelope = json.loads(raw_text)
            except json.JSONDecodeError:
                await send_error(websocket, "invalid_json", "Expected a valid JSON message.")
                continue

            msg_type = envelope.get("type")
            payload = envelope.get("payload") or {}

            if msg_type == "ping":
                if device_id:
                    registry.touch(device_id)
                    dev = registry.devices.get(device_id)
                    if dev:
                        await coordinator.refresh_device_ttl(device_id, dev.network_group)
                await send_json(websocket, "pong", {"ts": payload.get("ts")})
                continue

            if msg_type == "register":
                try:
                    profile = DeviceProfile(**payload)
                except ValidationError as exc:
                    await send_error(websocket, "invalid_profile", str(exc.errors()[0]["msg"]))
                    continue

                previous = registry.devices.get(profile.id)
                if previous and previous.websocket is not websocket:
                    try:
                        await previous.websocket.close(code=1000, reason="Replaced by new session")
                    except Exception:
                        pass

                entry = registry.register(profile, websocket, client_ip)
                device_id = entry.profile.id
                await coordinator.set_device_presence(
                    device_id,
                    entry.pair_pin,
                    entry.network_group,
                    entry.to_public().model_dump(),
                )
                logger.info(
                    "Registered %s (%s) pin=%s group=%s",
                    device_id,
                    entry.profile.name,
                    entry.pair_pin,
                    entry.network_group,
                )

                await send_json(
                    websocket,
                    "registered",
                    {
                        "device_id": device_id,
                        "pair_pin": entry.pair_pin,
                        "network_group": entry.network_group,
                        "devices": [d.model_dump() for d in registry.get_visible_devices(device_id)],
                    },
                )
                audience = collect_audience(entry)
                audience.discard(device_id)
                await broadcast_presence_for(audience)
                await coordinator.publish_event(
                    "presence_group",
                    None,
                    {"network_group": entry.network_group},
                )
                continue

            if not device_id or device_id not in registry.devices:
                await send_error(websocket, "not_registered", "Send a 'register' message first.")
                continue

            registry.touch(device_id)
            me = registry.devices[device_id]

            if msg_type == "update_profile":
                name = payload.get("name")
                trusted_ids = payload.get("trusted_ids")
                registry.update_profile(
                    device_id,
                    name=name if isinstance(name, str) else None,
                    trusted_ids=trusted_ids if isinstance(trusted_ids, list) else None,
                )
                await coordinator.set_device_presence(
                    device_id,
                    me.pair_pin,
                    me.network_group,
                    me.to_public().model_dump(),
                )
                await send_json(websocket, "profile_updated", {"name": me.profile.name})
                await broadcast_presence_for(collect_audience(me))

            elif msg_type == "regenerate_pin":
                old_pin = me.pair_pin
                new_pin = registry.regenerate_pin(device_id)
                if new_pin:
                    await coordinator.remove_device_presence(device_id, old_pin, me.network_group)
                    await coordinator.set_device_presence(
                        device_id,
                        new_pin,
                        me.network_group,
                        me.to_public().model_dump(),
                    )
                    await send_json(websocket, "pin_updated", {"pair_pin": new_pin})

            elif msg_type == "pair_request":
                allowed = await coordinator.check_rate_limit(f"pair:{device_id}", max_requests=20, window_seconds=60)
                if not allowed:
                    await send_error(websocket, "rate_limited", "Too many pairing attempts. Wait a minute & try again.")
                    continue

                target_id = payload.get("target_device_id")
                via = payload.get("via", "nearby")
                auto_if_trusted = bool(payload.get("auto_if_trusted", True))
                if not isinstance(target_id, str):
                    await send_error(websocket, "invalid_target", "Missing target_device_id.")
                    continue

                target = registry.devices.get(target_id)
                if not target:
                    await send_error(websocket, "device_offline", "That device is no longer online.")
                    await push_presence(device_id)
                    continue

                if registry.are_paired(device_id, target_id):
                    await send_json(
                        websocket,
                        "pair_accepted",
                        {
                            "peer": target.to_public(
                                viewer_id=device_id,
                                hint="trusted" if target_id in me.profile.trusted_ids else "nearby",
                            ).model_dump(),
                            "role": "initiator",
                            "verification_code": "",
                        },
                    )
                    continue

                if auto_if_trusted and registry.can_auto_pair_trusted(device_id, target_id):
                    registry.pair_directly(device_id, target_id)
                    await send_json(
                        me.websocket,
                        "pair_accepted",
                        {
                            "peer": target.to_public(viewer_id=device_id, hint="trusted").model_dump(),
                            "role": "initiator",
                            "verification_code": "TRUSTED",
                            "auto": True,
                        },
                    )
                    await send_json(
                        target.websocket,
                        "pair_accepted",
                        {
                            "peer": me.to_public(viewer_id=target_id, hint="trusted").model_dump(),
                            "role": "responder",
                            "verification_code": "TRUSTED",
                            "auto": True,
                        },
                    )
                    await broadcast_presence_for({device_id, target_id})
                    continue

                req = registry.create_pairing_request(
                    device_id,
                    target_id,
                    via=via if via in ("nearby", "pin", "qr", "trusted") else "nearby",
                )
                if not req:
                    await send_error(websocket, "pair_failed", "Unable to create pairing request.")
                    continue

                await send_json(
                    target.websocket,
                    "pair_incoming",
                    {
                        "request_id": req.request_id,
                        "from_device": me.to_public(
                            viewer_id=target_id,
                            hint="nearby" if me.network_group == target.network_group else "code",
                        ).model_dump(),
                        "verification_code": req.verification_code,
                        "via": req.via,
                    },
                )
                await send_json(
                    me.websocket,
                    "pair_sent",
                    {
                        "request_id": req.request_id,
                        "target_device": target.to_public(
                            viewer_id=device_id,
                            hint="nearby" if me.network_group == target.network_group else "code",
                        ).model_dump(),
                        "verification_code": req.verification_code,
                        "via": req.via,
                    },
                )

            elif msg_type == "pair_by_pin":
                rate_key = f"pin:{client_ip or device_id}"
                allowed = await coordinator.check_rate_limit(rate_key, max_requests=10, window_seconds=60)
                if not allowed:
                    await send_error(
                        websocket,
                        "rate_limited",
                        "Too many PIN attempts. Please wait a minute before trying again.",
                    )
                    continue

                pin = str(payload.get("pin", "")).strip()
                via = payload.get("via", "pin")
                target = registry.resolve_pin(pin)
                if not target:
                    await send_error(
                        websocket,
                        "pin_not_found",
                        "No active device matches that 6-digit code. Refresh the code & try again.",
                    )
                    continue
                if target.profile.id == device_id:
                    await send_error(
                        websocket,
                        "self_pair",
                        "That’s this device’s code. Enter the code shown on your other device.",
                    )
                    continue

                req = registry.create_pairing_request(
                    device_id,
                    target.profile.id,
                    via="qr" if via == "qr" else "pin",
                )
                if not req:
                    await send_error(websocket, "pair_failed", "Unable to create pairing request.")
                    continue

                await send_json(
                    target.websocket,
                    "pair_incoming",
                    {
                        "request_id": req.request_id,
                        "from_device": me.to_public(viewer_id=target.profile.id, hint="code").model_dump(),
                        "verification_code": req.verification_code,
                        "via": req.via,
                    },
                )
                await send_json(
                    me.websocket,
                    "pair_sent",
                    {
                        "request_id": req.request_id,
                        "target_device": target.to_public(viewer_id=device_id, hint="code").model_dump(),
                        "verification_code": req.verification_code,
                        "via": req.via,
                    },
                )

            elif msg_type == "pair_accept":
                request_id = payload.get("request_id")
                if not isinstance(request_id, str):
                    await send_error(websocket, "invalid_request", "Missing request_id.")
                    continue
                result = registry.accept_pairing(request_id, device_id)
                if not result:
                    await send_error(websocket, "request_expired", "That pairing request is no longer active.")
                    continue
                sender, target, req = result
                hint = "nearby" if sender.network_group == target.network_group else "code"
                await send_json(
                    sender.websocket,
                    "pair_accepted",
                    {
                        "request_id": req.request_id,
                        "peer": target.to_public(viewer_id=sender.profile.id, hint=hint).model_dump(),
                        "role": "initiator",
                        "verification_code": req.verification_code,
                    },
                )
                await send_json(
                    target.websocket,
                    "pair_accepted",
                    {
                        "request_id": req.request_id,
                        "peer": sender.to_public(viewer_id=target.profile.id, hint=hint).model_dump(),
                        "role": "responder",
                        "verification_code": req.verification_code,
                    },
                )
                await broadcast_presence_for({sender.profile.id, target.profile.id})

            elif msg_type == "pair_reject":
                request_id = payload.get("request_id")
                if not isinstance(request_id, str):
                    continue
                result = registry.reject_pairing(request_id, device_id)
                if not result:
                    continue
                other, req = result
                if other:
                    await send_json(
                        other.websocket,
                        "pair_rejected",
                        {
                            "request_id": req.request_id,
                            "by_device_id": device_id,
                            "by_device_name": me.profile.name,
                        },
                    )

            elif msg_type == "unpair":
                peer_id = payload.get("peer_id")
                if not isinstance(peer_id, str):
                    continue
                _, peer = registry.unpair(device_id, peer_id)
                if peer:
                    await send_json(
                        peer.websocket,
                        "peer_disconnected",
                        {"peer_id": device_id, "reason": "unpaired"},
                    )
                await broadcast_presence_for({device_id, peer_id})

            elif msg_type in ("webrtc_offer", "webrtc_answer", "webrtc_ice", "e2ee_pubkey"):
                target_id = payload.get("target_device_id")
                if not isinstance(target_id, str) or not registry.are_paired(device_id, target_id):
                    await send_error(websocket, "not_paired", "Devices must be paired first.")
                    continue
                forward_payload = dict(payload)
                forward_payload["from_device_id"] = device_id
                delivered = await deliver_to_device(target_id, msg_type, forward_payload)
                if not delivered:
                    await send_error(websocket, "device_offline", "Peer device went offline.")

            elif msg_type == "clip_relay":
                target_id = payload.get("target_device_id")
                if not isinstance(target_id, str) or not registry.are_paired(device_id, target_id):
                    await send_error(websocket, "not_paired", "Connect to a device before sending.")
                    continue
                clip_data = payload.get("clip")
                encrypted_envelope = payload.get("encrypted")
                if not isinstance(clip_data, dict) and not isinstance(encrypted_envelope, dict):
                    await send_error(websocket, "invalid_clip", "Missing clip payload.")
                    continue

                outbound: dict[str, Any] = {
                    "from_device_id": device_id,
                    "transport": "relay",
                }
                if isinstance(encrypted_envelope, dict):
                    outbound["encrypted"] = encrypted_envelope
                if isinstance(clip_data, dict):
                    outbound["clip"] = clip_data

                delivered = await deliver_to_device(target_id, "clip_received", outbound)
                if not delivered:
                    await send_error(websocket, "device_offline", "Peer device went offline.")
                    continue
                await send_json(
                    me.websocket,
                    "clip_ack",
                    {
                        "clip_id": (clip_data or {}).get("id") or payload.get("clip_id"),
                        "target_device_id": target_id,
                        "transport": "relay",
                        "encrypted": isinstance(encrypted_envelope, dict),
                    },
                )

            else:
                await send_error(websocket, "unknown_message", f"Unsupported message type: {msg_type}")

    except WebSocketDisconnect:
        pass
    except Exception as exc:
        logger.exception("WebSocket error for device %s: %s", device_id, exc)
    finally:
        if device_id:
            entry = registry.devices.get(device_id)
            if entry and entry.websocket is websocket:
                audience = collect_audience(entry)
                former_peers = registry.unregister(device_id, websocket=websocket)
                await coordinator.remove_device_presence(device_id, entry.pair_pin, entry.network_group)
                audience.update(former_peers)
                audience.discard(device_id)
                for peer_id in former_peers:
                    await deliver_to_device(
                        peer_id,
                        "peer_disconnected",
                        {"peer_id": device_id, "reason": "offline"},
                    )
                await broadcast_presence_for(audience)
                await coordinator.publish_event(
                    "presence_group",
                    None,
                    {"network_group": entry.network_group},
                )
                logger.info("Unregistered %s", device_id)
