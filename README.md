# ClipMesh

A zero-install, account-free cross-platform shared clipboard and peer-to-peer file sync web app built with **Next.js 15**, **FastAPI WebSockets**, **WebRTC Data Channels**, and **Web Crypto E2EE**.

Open ClipMesh on two or more devices, discover each other automatically on the same network (or pair across any network with a QR code / 6-digit PIN), confirm the matching 4-digit verification code, and sync text, links, images, and files in real time.

## Live Demo

- **Web App (Vercel):** [https://clipmesh.vercel.app](https://clipmesh.vercel.app/)
- **Signaling Server (Render):** [https://clipmesh-signaling.onrender.com/health](https://clipmesh-signaling.onrender.com/health)
- **Repository:** [https://github.com/pranav172/clipMesh](https://github.com/pranav172/clipMesh)

> **Note:** The signaling server runs on Render's free tier, so it sleeps after ~15 minutes of inactivity. On your first visit after a break, it may take 15–30 seconds to wake up and assign your pairing code.

## Key Features

- **Automatic Device Discovery** — Persistent WebSocket presence groups devices by their public IP (`pub:<ip>`). Devices on different networks stay completely invisible to each other unless paired via PIN/QR.
- **Mutual Pairing & Verification** — Every connection requires explicit approval with a matching 4-digit verification code. Cross-network pairing works via QR code (`/?pair=<PIN>`) or 6-digit PIN, protected by sliding-window rate limiting.
- **Direct Peer-to-Peer Transfer (WebRTC)** — Text, links, images, and files stream directly over ordered `RTCDataChannel` connections using `File.slice()` in 64 KB chunks (constant low RAM even for large files), with backpressure handling, cancelable progress bars, and live route detection (`LAN Direct` / `Direct P2P` / `TURN Relay`).
- **End-to-End Encrypted Relay Fallback** — When direct P2P cannot traverse a strict NAT/firewall, ClipMesh falls back to WebSocket relay encrypted with browser-native **ECDH P-256 + AES-256-GCM** (displaying a SHA-256 safety code on both screens). The signaling server never sees plaintext relayed clips.
- **Multi-Device Rooms** — Pair multiple devices at once and switch peers or broadcast with **All**.
- **Trusted Auto-Reconnect** — Optionally remember trusted devices in `localStorage` for instant reconnection, with exponential WebSocket backoff and 25s heartbeats.
- **Honest Clipboard UX** — Focus-based auto-sync where browser permissions allow (HTTPS / `localhost`), one-tap **Paste** button, global `Ctrl + V` / `⌘ + V` instant share, FNV-1a duplicate/loop suppression, and undoable local history.
- **Privacy by Design** — No accounts, no tracking, and no database. Clipboard history is stored strictly in each device's browser `localStorage`.
- **Optional Horizontal Scaling (Redis + TURN)** — Works out of the box in single-node in-memory mode; set `REDIS_URL` for multi-replica Pub/Sub signaling and distributed rate limiting, and `TURN_URL` + `TURN_SECRET` for HMAC time-limited TURN REST credentials.

## Architecture

```mermaid
flowchart LR
  A["Device A (Next.js PWA)"] <-->|"WSS Signaling & Presence"| S["FastAPI Signaling Server"]
  B["Device B (Next.js PWA)"] <-->|"WSS Signaling & Presence"| S
  A <-->|"DTLS Encrypted WebRTC DataChannel (64 KB Chunks)"| B
  S -.->|"Optional Redis Pub/Sub & Rate Limits"| R[("Redis")]
  A -.->|"Strict NAT Fallback"| T["STUN / TURN (coturn)"]
  B -.->|"Strict NAT Fallback"| T
```

- **Signaling & Discovery:** FastAPI handles WebSocket registration, heartbeat/timeout sweeping, IP-based network grouping, mutual pairing verification, and SDP/ICE forwarding.
- **Data Plane:** Content moves directly peer-to-peer over WebRTC Data Channels. If direct P2P fails, payloads fall back to an E2EE WebSocket relay (capped at 2 MB).
- **Security Isolation:** Unpaired devices cannot send clips, WebRTC offers, or encryption keys to each other.

## Browser Limitations (Honest Expectations)

| Feature | Website Only |
| --- | --- |
| Automatic device discovery | Yes (via WebSocket signaling) |
| One-click / QR / PIN pairing | Yes |
| Real-time text, link & file sync | Yes |
| Clipboard auto-sync while tab is focused | Yes (on HTTPS / `localhost`, with permission) |
| Clipboard sync in the background | Not reliably (browser security restriction) |
| Sync when browser is closed | No |

## Tech Stack

| Layer | Technology |
| --- | --- |
| Frontend | Next.js 15, React 19, TypeScript, Tailwind CSS v4 |
| Typography | Geist Sans & IBM Plex Mono |
| Icons & QR | Lucide React, `qrcode.react` |
| Backend | FastAPI, Uvicorn, Pydantic v2, WebSockets |
| Peer-to-Peer | WebRTC (`RTCPeerConnection` + `RTCDataChannel`) |
| Relay Encryption | Web Crypto API (`ECDH P-256` + `AES-256-GCM`) |
| Scaling (Optional) | Redis Pub/Sub, `coturn` TURN server |
| Hosting | Vercel (Frontend), Render / Fly.io (Backend) |

## Repository Structure

```text
clipMesh/
├── backend/
│   ├── main.py             # FastAPI WebSocket signaling, /api/ice-servers, E2EE relay, rate limits
│   ├── registry.py         # Device presence, IP network grouping, PIN & mutual pairing state
│   ├── redis_store.py      # Optional Redis Pub/Sub + TTL presence + distributed rate limiter
│   ├── models.py           # Pydantic schemas
│   ├── fly.toml            # Fly.io deployment config (auto-TLS WSS)
│   ├── Dockerfile          # Production container image
│   └── tests/              # pytest suite + live WebSocket E2E script
├── frontend/
│   ├── src/
│   │   ├── app/            # Next.js App Router layout, page, & design tokens
│   │   ├── components/     # Header, RadarDiscovery, SharedWorkspace, Modals, HistoryPanel
│   │   ├── lib/            # wsClient, webrtc, e2ee, clipboard, device, protocol
│   │   └── types/          # Shared TypeScript interfaces
│   ├── public/             # PWA manifest, service worker, SVG icon
│   ├── vercel.json         # Security & SW cache headers
│   └── tests/e2e/          # Playwright two-context E2E spec
├── infra/coturn/           # Hardened coturn TURN server configuration
├── docker-compose.yml      # Local/self-hosted stack (Redis + backend + optional coturn)
└── render.yaml             # Render Blueprint for signaling server
```

## Local Development

### 1. Start the FastAPI Signaling Server

```powershell
backend\.venv\Scripts\uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload
```

*(On macOS/Linux, activate your venv and run `uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload`.)*

### 2. Start the Next.js Frontend

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:3000` on your laptop. To test on your phone over the same Wi-Fi, open `http://<YOUR_LAN_IP>:3000` (ClipMesh automatically targets `ws://<YOUR_LAN_IP>:8000/ws` on local/LAN hosts).

## Running Tests

```powershell
# Backend unit & integration tests (8 tests: discovery, pairing, PIN, trusted reconnect, TURN HMAC, rate limit, E2EE)
backend\.venv\Scripts\pytest.exe backend\tests -v

# Live WebSocket E2E smoke test
backend\.venv\Scripts\python.exe backend\tests\e2e_live.py ws://127.0.0.1:8000/ws

# Frontend TypeScript check & production build
npm --prefix frontend run typecheck
npm --prefix frontend run build
```

Optional Playwright two-browser E2E test:

```bash
npm --prefix frontend install -D @playwright/test
npx --prefix frontend playwright install chromium
npx --prefix frontend playwright test
```

## Environment Variables

### Frontend (`frontend/.env.local` or Vercel)

| Variable | Description |
| --- | --- |
| `NEXT_PUBLIC_WS_URL` | Signaling WebSocket URL (e.g. `wss://clipmesh-signaling.onrender.com/ws`). Automatically normalized if entered as `https://` or without `/ws`. |
| `NEXT_PUBLIC_TURN_URL` | Optional fallback TURN URL if `/api/ice-servers` is unreachable |
| `NEXT_PUBLIC_TURN_USERNAME` | Optional static TURN username |
| `NEXT_PUBLIC_TURN_CREDENTIAL` | Optional static TURN credential |

### Backend (Render / Fly.io / Docker)

| Variable | Description |
| --- | --- |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins (e.g. `https://clipmesh.vercel.app`) |
| `REDIS_URL` | Optional Redis connection URL for multi-instance Pub/Sub & distributed rate limiting |
| `TURN_URL` | Optional TURN server URL(s), comma-separated |
| `TURN_SECRET` | Optional HMAC-SHA1 secret for time-limited TURN REST credentials (`coturn`) |
| `TURN_TTL_SECONDS` | TURN credential TTL in seconds (default `3600`) |
| `TURN_USERNAME` / `TURN_CREDENTIAL` | Optional static TURN credentials (used when `TURN_SECRET` is unset) |

## Scalability Notes

- **Today (Free Tier, Single Node):** FastAPI's async WebSocket server comfortably handles **hundreds of concurrent connections** in memory, and actual file/clipboard bytes travel **peer-to-peer** (so the server barely uses bandwidth).
- **At Larger Scale (Thousands+ Concurrent Users):**
  1. Enable **Redis** (`REDIS_URL`) so multiple backend replicas share presence, PINs, and Pub/Sub signaling.
  2. Move off free-tier sleep to an always-on backend instance (e.g. Render Starter / Fly.io).
  3. Add a managed or self-hosted **TURN server** (`coturn`, Cloudflare Calls, or Metered.ca) so strict corporate/5G NATs succeed ~100% of the time.
  4. Restrict `ALLOWED_ORIGINS` to your production domain.

## License

MIT — built by [Pranav Raj](https://github.com/pranav172).
