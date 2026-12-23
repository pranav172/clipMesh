from __future__ import annotations

import sys
from pathlib import Path

from fastapi.testclient import TestClient

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from main import app, build_ice_servers, coordinator, registry


def setup_function() -> None:
    registry.devices.clear()
    registry.pin_to_device.clear()
    registry.pending_requests.clear()
    coordinator.local_limiter.reset()


def _profile(device_id: str, name: str):
    return {
        "id": device_id,
        "name": name,
        "os": "Windows",
        "browser": "Chrome",
        "device_type": "laptop",
        "avatar_color": "#2563EB",
        "trusted_ids": [],
    }


def test_ice_servers_default_and_hmac_turn(monkeypatch) -> None:
    monkeypatch.delenv("TURN_URL", raising=False)
    monkeypatch.delenv("TURN_SECRET", raising=False)
    client = TestClient(app)
    res = client.get("/api/ice-servers")
    assert res.status_code == 200
    body = res.json()
    assert body["turnConfigured"] is False
    assert any("stun:" in str(s["urls"]) for s in body["iceServers"])

    monkeypatch.setenv("TURN_URL", "turn:turn.example.com:3478")
    monkeypatch.setenv("TURN_SECRET", "super-secret-key")
    servers = build_ice_servers()
    turn_entries = [s for s in servers if "turn:" in str(s["urls"])]
    assert len(turn_entries) == 1
    assert ":clipmesh" in turn_entries[0]["username"]
    assert len(turn_entries[0]["credential"]) > 10


def test_pin_rate_limiting() -> None:
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws:
        ws.send_json({"type": "register", "payload": _profile("attacker-1", "Tester")})
        ws.receive_json()

        codes = []
        for _ in range(12):
            ws.send_json({"type": "pair_by_pin", "payload": {"pin": "000000"}})
            msg = ws.receive_json()
            codes.append(msg["payload"]["code"])

        assert "pin_not_found" in codes
        assert "rate_limited" in codes


def test_e2ee_pubkey_and_encrypted_relay() -> None:
    client = TestClient(app)
    with client.websocket_connect("/ws") as ws1, client.websocket_connect("/ws") as ws2:
        ws1.send_json({"type": "register", "payload": _profile("peer-a", "Laptop")})
        ws1.receive_json()
        ws2.send_json({"type": "register", "payload": _profile("peer-b", "Phone")})
        ws2.receive_json()
        ws1.receive_json()  # devices_updated

        # Unpaired key exchange must be blocked
        ws1.send_json({"type": "e2ee_pubkey", "payload": {"target_device_id": "peer-b", "pubkey": "ABC"}})
        err = ws1.receive_json()
        assert err["type"] == "error"
        assert err["payload"]["code"] == "not_paired"

        # Pair peers
        ws1.send_json({"type": "pair_request", "payload": {"target_device_id": "peer-b"}})
        incoming = ws2.receive_json()
        ws1.receive_json()  # pair_sent
        ws2.send_json({"type": "pair_accept", "payload": {"request_id": incoming["payload"]["request_id"]}})
        ws1.receive_json()  # pair_accepted
        ws2.receive_json()  # pair_accepted
        ws1.receive_json()  # devices_updated
        ws2.receive_json()  # devices_updated

        # Forward E2EE public key
        ws1.send_json({"type": "e2ee_pubkey", "payload": {"target_device_id": "peer-b", "pubkey": "PUBKEY_A"}})
        key_msg = ws2.receive_json()
        assert key_msg["type"] == "e2ee_pubkey"
        assert key_msg["payload"]["pubkey"] == "PUBKEY_A"
        assert key_msg["payload"]["from_device_id"] == "peer-a"

        # Relay encrypted envelope with no plaintext clip field
        ws1.send_json({
            "type": "clip_relay",
            "payload": {
                "target_device_id": "peer-b",
                "clip_id": "enc-1",
                "encrypted": {"alg": "ECDH-P256+AES-256-GCM", "iv": "aaaa", "ct": "bbbb"},
            },
        })
        recv = ws2.receive_json()
        ack = ws1.receive_json()
        assert recv["type"] == "clip_received"
        assert "clip" not in recv["payload"]
        assert recv["payload"]["encrypted"]["alg"] == "ECDH-P256+AES-256-GCM"
        assert ack["payload"]["encrypted"] is True
