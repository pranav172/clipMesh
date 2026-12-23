from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app, registry
from registry import normalize_network_group


def setup_function() -> None:
    registry.devices.clear()
    registry.pin_to_device.clear()
    registry.pending_requests.clear()


def test_normalize_network_group() -> None:
    assert normalize_network_group("127.0.0.1") == "local"
    assert normalize_network_group("::1") == "local"
    assert normalize_network_group("192.168.1.42") == "local"
    assert normalize_network_group("10.0.0.5") == "local"
    assert normalize_network_group("203.0.113.10") == "pub:203.0.113.10"
    assert normalize_network_group("203.0.113.10, 10.0.0.1") == "pub:203.0.113.10"


def _device_profile(device_id: str, name: str, device_type: str = "laptop", trusted_ids: list[str] | None = None):
    return {
        "id": device_id,
        "name": name,
        "os": "Windows",
        "browser": "Chrome",
        "device_type": device_type,
        "avatar_color": "#2563EB",
        "trusted_ids": trusted_ids or [],
    }


def test_health_endpoint() -> None:
    client = TestClient(app)
    res = client.get("/health")
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "ok"
    assert body["online_devices"] == 0


def test_discovery_pairing_and_relay() -> None:
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws1, client.websocket_connect("/ws") as ws2:
        ws1.send_json({"type": "register", "payload": _device_profile("laptop-1", "Pranav's Laptop", "laptop")})
        reg1 = ws1.receive_json()
        assert reg1["type"] == "registered"
        assert len(reg1["payload"]["pair_pin"]) == 6
        assert reg1["payload"]["devices"] == []

        ws2.send_json({"type": "register", "payload": _device_profile("phone-1", "Pranav's Phone", "phone")})
        reg2 = ws2.receive_json()
        assert reg2["type"] == "registered"
        assert len(reg2["payload"]["devices"]) == 1
        assert reg2["payload"]["devices"][0]["id"] == "laptop-1"

        upd1 = ws1.receive_json()
        assert upd1["type"] == "devices_updated"
        assert upd1["payload"]["devices"][0]["id"] == "phone-1"

        # Before pairing, relay should be rejected
        ws1.send_json({"type": "clip_relay", "payload": {"target_device_id": "phone-1", "clip": {"id": "c0", "text": "nope"}}})
        err = ws1.receive_json()
        assert err["type"] == "error"
        assert err["payload"]["code"] == "not_paired"

        # Initiate pairing
        ws1.send_json({"type": "pair_request", "payload": {"target_device_id": "phone-1"}})
        incoming = ws2.receive_json()
        sent = ws1.receive_json()
        assert incoming["type"] == "pair_incoming"
        assert sent["type"] == "pair_sent"
        assert incoming["payload"]["verification_code"] == sent["payload"]["verification_code"]

        # Accept pairing
        ws2.send_json({"type": "pair_accept", "payload": {"request_id": incoming["payload"]["request_id"]}})
        acc1 = ws1.receive_json()
        acc2 = ws2.receive_json()
        assert acc1["type"] == "pair_accepted"
        assert acc2["type"] == "pair_accepted"
        assert acc1["payload"]["role"] == "initiator"
        assert acc2["payload"]["role"] == "responder"

        # Drain presence updates
        assert ws1.receive_json()["type"] == "devices_updated"
        assert ws2.receive_json()["type"] == "devices_updated"

        # Relay a clip after pairing
        ws1.send_json({
            "type": "clip_relay",
            "payload": {
                "target_device_id": "phone-1",
                "clip": {"id": "clip-1", "kind": "link", "text": "https://github.com/example"},
            },
        })
        recv = ws2.receive_json()
        ack = ws1.receive_json()
        assert recv["type"] == "clip_received"
        assert recv["payload"]["clip"]["text"] == "https://github.com/example"
        assert ack["type"] == "clip_ack"
        assert ack["payload"]["clip_id"] == "clip-1"


def test_cross_network_pin_pairing() -> None:
    client = TestClient(app)
    with (
        client.websocket_connect("/ws", headers={"x-forwarded-for": "198.51.100.1"}) as ws1,
        client.websocket_connect("/ws", headers={"x-forwarded-for": "203.0.113.99"}) as ws2,
    ):
        ws1.send_json({"type": "register", "payload": _device_profile("dev-a", "Work Laptop")})
        reg1 = ws1.receive_json()
        pin1 = reg1["payload"]["pair_pin"]

        ws2.send_json({"type": "register", "payload": _device_profile("dev-b", "Mobile 5G", "phone")})
        reg2 = ws2.receive_json()
        # Different public IPs -> not visible automatically
        assert reg2["payload"]["devices"] == []

        # Pair using 6-digit PIN across networks
        ws2.send_json({"type": "pair_by_pin", "payload": {"pin": pin1, "via": "pin"}})
        incoming = ws1.receive_json()
        sent = ws2.receive_json()
        assert incoming["type"] == "pair_incoming"
        assert incoming["payload"]["from_device"]["id"] == "dev-b"
        assert incoming["payload"]["via"] == "pin"
        assert sent["type"] == "pair_sent"


def test_trusted_auto_reconnect_pairing() -> None:
    client = TestClient(app)
    with (
        client.websocket_connect("/ws", headers={"x-forwarded-for": "198.51.100.1"}) as ws1,
        client.websocket_connect("/ws", headers={"x-forwarded-for": "203.0.113.99"}) as ws2,
    ):
        ws1.send_json({"type": "register", "payload": _device_profile("dev-1", "Laptop", trusted_ids=["dev-2"])})
        ws1.receive_json()
        ws2.send_json({"type": "register", "payload": _device_profile("dev-2", "Phone", "phone", trusted_ids=["dev-1"])})
        reg2 = ws2.receive_json()
        # Mutually trusted devices see each other across networks
        assert len(reg2["payload"]["devices"]) == 1
        assert reg2["payload"]["devices"][0]["network_hint"] == "trusted"
        ws1.receive_json()  # devices_updated

        ws2.send_json({"type": "pair_request", "payload": {"target_device_id": "dev-1"}})
        acc2 = ws2.receive_json()
        acc1 = ws1.receive_json()
        assert acc2["type"] == "pair_accepted"
        assert acc1["type"] == "pair_accepted"
        assert acc2["payload"]["auto"] is True
