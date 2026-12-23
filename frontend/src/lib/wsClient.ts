import type { ServerConnectionState, WSMessage } from "@/types/clipmesh";

type MessageHandler = (msg: WSMessage) => void;
type StatusHandler = (state: ServerConnectionState) => void;
type LatencyHandler = (latencyMs: number) => void;

const DEFAULT_PROD_WS_URL = "wss://clipmesh-signaling.onrender.com/ws";

function isLocalHostname(hostname: string): boolean {
  return (
    hostname === "localhost" ||
    hostname === "127.0.0.1" ||
    hostname === "::1" ||
    hostname.endsWith(".local") ||
    /^10\.\d+\.\d+\.\d+$/.test(hostname) ||
    /^192\.168\.\d+\.\d+$/.test(hostname) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(hostname)
  );
}

export function normalizeWebSocketUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "";
  let normalized = trimmed
    .replace(/^https:\/\//i, "wss://")
    .replace(/^http:\/\//i, "ws://");
  if (!/^wss?:\/\//i.test(normalized)) {
    normalized = `wss://${normalized}`;
  }
  try {
    const parsed = new URL(normalized);
    if (!parsed.pathname || parsed.pathname === "/") {
      parsed.pathname = "/ws";
    }
    return parsed.toString();
  } catch {
    return normalized;
  }
}

export function resolveWebSocketUrl(): string {
  const configured = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (configured) return normalizeWebSocketUrl(configured);

  if (typeof window === "undefined") {
    return "ws://localhost:8000/ws";
  }

  const host = window.location.hostname;
  if (isLocalHostname(host)) {
    const protocol = window.location.protocol === "https:" ? "wss:" : "ws:";
    return `${protocol}//${host}:8000/ws`;
  }

  return DEFAULT_PROD_WS_URL;
}

export class SignalingClient {
  private ws: WebSocket | null = null;
  private url: string;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private intentionallyClosed = false;
  private messageHandlers = new Set<MessageHandler>();
  private statusHandlers = new Set<StatusHandler>();
  private latencyHandlers = new Set<LatencyHandler>();
  private onOpenCallback: (() => void) | null = null;

  constructor(url?: string) {
    this.url = url || resolveWebSocketUrl();
  }

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.add(handler);
    return () => this.messageHandlers.delete(handler);
  }

  onStatus(handler: StatusHandler): () => void {
    this.statusHandlers.add(handler);
    return () => this.statusHandlers.delete(handler);
  }

  onLatency(handler: LatencyHandler): () => void {
    this.latencyHandlers.add(handler);
    return () => this.latencyHandlers.delete(handler);
  }

  setOnOpen(cb: () => void): void {
    this.onOpenCallback = cb;
  }

  private emitStatus(state: ServerConnectionState): void {
    this.statusHandlers.forEach((h) => h(state));
  }

  connect(): void {
    this.intentionallyClosed = false;
    this.clearReconnectTimer();

    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    this.emitStatus(this.reconnectAttempts > 0 ? "reconnecting" : "connecting");

    try {
      const socket = new WebSocket(this.url);
      this.ws = socket;

      socket.onopen = () => {
        if (this.ws !== socket) return;
        this.reconnectAttempts = 0;
        this.emitStatus("online");
        this.startHeartbeat();
        this.onOpenCallback?.();
      };

      socket.onmessage = (event) => {
        if (this.ws !== socket) return;
        try {
          const parsed = JSON.parse(String(event.data)) as WSMessage;
          if (parsed.type === "pong" && typeof parsed.payload?.ts === "number") {
            const rtt = Math.max(1, Math.round(Date.now() - parsed.payload.ts));
            this.latencyHandlers.forEach((h) => h(rtt));
            return;
          }
          this.messageHandlers.forEach((h) => h(parsed));
        } catch {
          // Ignore malformed payloads
        }
      };

      socket.onerror = () => {
        // Error will be followed by onclose
      };

      socket.onclose = () => {
        if (this.ws !== socket) return;
        this.stopHeartbeat();
        this.ws = null;
        if (this.intentionallyClosed) {
          this.emitStatus("offline");
          return;
        }
        this.scheduleReconnect();
      };
    } catch {
      this.scheduleReconnect();
    }
  }

  send(type: string, payload: Record<string, unknown> = {}): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify({ type, payload }));
      return true;
    } catch {
      return false;
    }
  }

  reconnectNow(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) return;
    this.reconnectAttempts = 0;
    this.clearReconnectTimer();
    this.connect();
  }

  disconnect(): void {
    this.intentionallyClosed = true;
    this.clearReconnectTimer();
    this.stopHeartbeat();
    if (this.ws) {
      try {
        this.ws.close(1000, "Client closed");
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    this.emitStatus("offline");
  }

  private startHeartbeat(): void {
    this.stopHeartbeat();
    this.heartbeatTimer = setInterval(() => {
      this.send("ping", { ts: Date.now() });
    }, 25000);
  }

  private stopHeartbeat(): void {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
  }

  private clearReconnectTimer(): void {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
  }

  private scheduleReconnect(): void {
    this.clearReconnectTimer();
    this.reconnectAttempts += 1;
    const delayMs = Math.min(15000, 1000 * Math.pow(2, Math.min(this.reconnectAttempts - 1, 4)));
    this.emitStatus("reconnecting");
    this.reconnectTimer = setTimeout(() => {
      if (!this.intentionallyClosed) {
        this.connect();
      }
    }, delayMs);
  }
}
