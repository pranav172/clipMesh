# ClipMesh

A zero-install, account-free cross-platform shared clipboard & peer-to-peer file sync web app.

Open ClipMesh on two or more devices, discover each other automatically, approve the connection with a matching 4-digit verification code (or pair across networks via QR / 6-digit PIN), and exchange text, links, images, & files over **WebRTC Data Channels** with **end-to-end encrypted (`ECDH P-256 + AES-256-GCM`)** WebSocket relay fallback.

## Features

- **Automatic Device Discovery**: Persistent WebSocket presence grouped by local network or public IP.
- **Mutual Pairing & Brute-Force Protection**: One-click request with 4-digit code confirmation, QR / 6-digit PIN cross-network pairing, & sliding-window rate limiting.
- **WebRTC P2P + Streaming File Transfer**: Direct ordered Data Channels using `File.slice()` in 64 KB chunks (constant low memory for large files), cancelable progress bar, & live route detection (`LAN Direct` / `Direct P2P` / `TURN Relay`).
- **End-to-End Encrypted Relay Fallback**: Browser-native Web Crypto (`ECDH P-256 + AES-256-GCM`) with SHA-256 safety code when on HTTPS or `localhost`.
- **Multi-Device Rooms**: Pair multiple devices at once & switch peers or broadcast with **Send to All**.
- **Optional Redis Pub/Sub Coordinator**: Zero-config in-memory mode locally; set `REDIS_URL` for multi-instance discovery, TTL presence, & distributed rate limiting.
- **Dynamic TURN Support**: `/api/ice-servers` supports static credentials or time-limited HMAC-SHA1 TURN REST API credentials (`TURN_SECRET`, compatible with `coturn`).
- **Accessible PWA**: Full keyboard support, WCAG 2.2 focus/contrast, `prefers-reduced-motion`, Undo toasts, local-only clipboard history, & installable service worker.

## Architecture

```
clipMesh/
  backend/
    main.py           FastAPI signaling server, /api/ice-servers, E2EE relay, rate limiting
    registry.py       Presence, network grouping, PIN lookup & mutual pairing state
    redis_store.py    Optional Redis Pub/Sub + TTL presence + rate limiter adapter
    models.py         Pydantic schemas
    render.yaml       One-click Render Web Service + Redis blueprint
    fly.toml          Fly.io deployment config (auto-TLS WSS)
    tests/            pytest unit tests + live WebSocket E2E script
  frontend/
    src/              Next.js 15 + TypeScript + Tailwind CSS v4 PWA
    vercel.json       Vercel security & service worker headers
    tests/e2e/        Playwright two-context E2E spec
  infra/coturn/       Production-ready coturn config template
  docker-compose.yml  Local/prod stack (Redis + backend + optional coturn TURN)
```

## Quick Start (Local)

```powershell
# 1. Start FastAPI signaling server (in-memory mode, no Redis required)
backend\.venv\Scripts\uvicorn main:app --app-dir backend --host 0.0.0.0 --port 8000 --reload

# 2. Start Next.js frontend
npm --prefix frontend run dev
```

Open `http://localhost:3000` on your laptop (or `http://<LAN_IP>:3000` on your phone).

## Run Tests

```powershell
# Backend unit & upgrade tests (discovery, pairing, E2EE relay, TURN HMAC, rate limit)
backend\.venv\Scripts\pytest.exe backend\tests -v

# Live WebSocket E2E check against running backend
backend\.venv\Scripts\python.exe backend\tests\e2e_live.py ws://127.0.0.1:8000/ws

# Frontend TypeScript check
npm --prefix frontend run typecheck

# Optional Playwright browser E2E
npm --prefix frontend install -D @playwright/test
npx --prefix frontend playwright install chromium
npx --prefix frontend playwright test
```

## Production Deployment (HTTPS + Redis + TURN)

1. **Backend + Redis (Render or Fly.io)**
   - **Render:** Connect repo & apply [backend/render.yaml](backend/render.yaml) (provisions FastAPI + managed Redis).
   - **Fly.io:** `cd backend && fly launch --copy-config` (auto-TLS `wss://`).
   - **Docker Compose:** `docker compose up -d` (starts Redis + backend; add `--profile turn` for `coturn` after editing [infra/coturn/turnserver.conf](infra/coturn/turnserver.conf)).
2. **TURN Server (for strict NAT / 5G cellular)**
   - Set `TURN_URL` (e.g. `turn:turn.example.com:3478`) and either `TURN_SECRET` (HMAC time-limited credentials, recommended) or `TURN_USERNAME` + `TURN_CREDENTIAL`.
   - ClipMesh automatically fetches `/api/ice-servers` before negotiating WebRTC.
3. **Frontend (Vercel)**
   - Deploy `frontend/` to Vercel (uses [frontend/vercel.json](frontend/vercel.json)).
   - Set `NEXT_PUBLIC_WS_URL=wss://<your-backend-host>/ws`.
   - HTTPS unlocks `navigator.clipboard.readText()` and Web Crypto E2EE across all devices.

## Backend Environment Variables

| Variable | Description |
| --- | --- |
| `REDIS_URL` | Optional Redis URL (e.g. `redis://localhost:6379/0`) for multi-instance Pub/Sub & rate limiting |
| `ALLOWED_ORIGINS` | Comma-separated CORS origins (default `*`) |
| `TURN_URL` | Optional TURN server URL(s), comma-separated |
| `TURN_SECRET` | Optional HMAC-SHA1 secret for time-limited TURN REST credentials |
| `TURN_TTL_SECONDS` | Credential TTL in seconds (default `3600`) |
| `TURN_USERNAME` / `TURN_CREDENTIAL` | Optional static TURN credentials (used when `TURN_SECRET` is unset) |
