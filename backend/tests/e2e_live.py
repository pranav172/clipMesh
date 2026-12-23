"""Live WebSocket E2E smoke test against a running ClipMesh signaling server."""
from __future__ import annotations

import asyncio
import json
import sys

import websockets

WS_URL = sys.argv[1] if len(sys.argv) > 1 else "ws://127.0.0.1:8000/ws"


async def main() -> None:
    async with websockets.connect(WS_URL) as ws1, websockets.connect(WS_URL) as ws2:
        await ws1.send(json.dumps({
            "type": "register",
            "payload": {"id": "e2e-laptop", "name": "E2E Laptop", "os": "Windows", "browser": "Test", "device_type": "laptop"},
        }))
        reg1 = json.loads(await ws1.recv())
        assert reg1["type"] == "registered"

        await ws2.send(json.dumps({
            "type": "register",
            "payload": {"id": "e2e-phone", "name": "E2E Phone", "os": "Android", "browser": "Test", "device_type": "phone"},
        }))
        reg2 = json.loads(await ws2.recv())
        assert reg2["type"] == "registered"

        # Wait until presence list includes e2e-laptop
        assert any(d["id"] == "e2e-laptop" for d in reg2["payload"]["devices"])

        await ws2.send(json.dumps({"type": "pair_request", "payload": {"target_device_id": "e2e-laptop"}}))
        incoming = None
        for _ in range(5):
            msg = json.loads(await ws1.recv())
            if msg["type"] == "pair_incoming":
                incoming = msg
                break
        assert incoming is not None

        await ws1.send(json.dumps({"type": "pair_accept", "payload": {"request_id": incoming["payload"]["request_id"]}}))
        accepted_a = False
        for _ in range(5):
            msg = json.loads(await ws2.recv())
            if msg["type"] == "pair_accepted":
                accepted_a = True
                break
        assert accepted_a

        await ws2.send(json.dumps({
            "type": "clip_relay",
            "payload": {"target_device_id": "e2e-laptop", "clip": {"id": "e2e-clip", "kind": "link", "text": "https://clipmesh.test"}},
        }))
        received = False
        for _ in range(5):
            msg = json.loads(await ws1.recv())
            if msg["type"] == "clip_received" and msg["payload"]["clip"]["text"] == "https://clipmesh.test":
                received = True
                break
        assert received
        print("LIVE E2E PASS: discovery -> pairing -> clip_relay succeeded on", WS_URL)


if __name__ == "__main__":
    asyncio.run(main())
