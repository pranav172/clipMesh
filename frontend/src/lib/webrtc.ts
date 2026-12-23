import type { ClipItem, PeerChannelState, TransferProgress } from "@/types/clipmesh";
import { computeTextHash, createClipId } from "./protocol";

const CHUNK_SIZE = 64 * 1024; // 64 KB chunks for smooth cross-browser DataChannel streaming
const BUFFER_THRESHOLD = 512 * 1024;

interface IncomingFileBuffer {
  id: string;
  fileName: string;
  fileSize: number;
  mimeType: string;
  fromDeviceId: string;
  fromDeviceName: string;
  receivedBytes: number;
  chunks: ArrayBuffer[];
}

export interface WebRTCCallbacks {
  sendSignal: (
    type: "webrtc_offer" | "webrtc_answer" | "webrtc_ice",
    payload: Record<string, unknown>
  ) => void;
  onStateChange: (peerId: string, state: PeerChannelState, route?: "lan" | "stun" | "turn") => void;
  onClipReceived: (peerId: string, clip: ClipItem) => void;
  onTransferProgress: (progress: TransferProgress | null) => void;
}

function defaultIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ];
  const turnUrl = process.env.NEXT_PUBLIC_TURN_URL;
  if (turnUrl) {
    servers.push({
      urls: turnUrl,
      username: process.env.NEXT_PUBLIC_TURN_USERNAME || undefined,
      credential: process.env.NEXT_PUBLIC_TURN_CREDENTIAL || undefined,
    });
  }
  return servers;
}

const DEFAULT_PROD_API_BASE = "https://clipmesh-signaling.onrender.com";

function resolveApiBase(): string {
  const wsUrl = process.env.NEXT_PUBLIC_WS_URL?.trim();
  if (wsUrl) {
    return wsUrl.replace(/^wss:/, "https:").replace(/^ws:/, "http:").replace(/\/ws\/?$/, "");
  }
  if (typeof window === "undefined") return "http://localhost:8000";
  const host = window.location.hostname;
  const isLocal =
    host === "localhost" ||
    host === "127.0.0.1" ||
    host.endsWith(".local") ||
    /^10\.\d+\.\d+\.\d+$/.test(host) ||
    /^192\.168\.\d+\.\d+$/.test(host) ||
    /^172\.(1[6-9]|2\d|3[01])\.\d+\.\d+$/.test(host);
  if (isLocal) {
    const protocol = window.location.protocol === "https:" ? "https:" : "http:";
    return `${protocol}//${host}:8000`;
  }
  return DEFAULT_PROD_API_BASE;
}

async function fetchIceServers(): Promise<RTCIceServer[]> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetch(`${resolveApiBase()}/api/ice-servers`, {
      signal: controller.signal,
    });
    clearTimeout(timer);
    if (!res.ok) return defaultIceServers();
    const data = (await res.json()) as { iceServers?: RTCIceServer[] };
    if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
      return data.iceServers;
    }
  } catch {
    // Fall back silently to public STUN / env TURN
  }
  return defaultIceServers();
}

export class PeerConnectionManager {
  private peerId: string | null = null;
  private pc: RTCPeerConnection | null = null;
  private dc: RTCDataChannel | null = null;
  private pendingCandidates: RTCIceCandidateInit[] = [];
  private incomingFiles = new Map<string, IncomingFileBuffer>();
  private state: PeerChannelState = "idle";
  private callbacks: WebRTCCallbacks;
  private fallbackTimer: ReturnType<typeof setTimeout> | null = null;
  private activeSendId: string | null = null;
  private sendCancelled = false;

  constructor(callbacks: WebRTCCallbacks) {
    this.callbacks = callbacks;
  }

  getState(): PeerChannelState {
    return this.state;
  }

  getPeerId(): string | null {
    return this.peerId;
  }

  isDataChannelOpen(): boolean {
    return Boolean(this.dc && this.dc.readyState === "open");
  }

  cancelActiveSend(): void {
    if (!this.activeSendId) return;
    this.sendCancelled = true;
    if (this.dc && this.dc.readyState === "open") {
      try {
        this.dc.send(JSON.stringify({ type: "file_cancel", payload: { id: this.activeSendId } }));
      } catch {
        // Ignore
      }
    }
    this.activeSendId = null;
    this.callbacks.onTransferProgress(null);
  }

  private setState(state: PeerChannelState, route?: "lan" | "stun" | "turn"): void {
    this.state = state;
    if (this.peerId) {
      this.callbacks.onStateChange(this.peerId, state, route);
    }
  }

  private clearFallbackTimer(): void {
    if (this.fallbackTimer) {
      clearTimeout(this.fallbackTimer);
      this.fallbackTimer = null;
    }
  }

  private async detectSelectedRoute(pc: RTCPeerConnection): Promise<"lan" | "stun" | "turn" | undefined> {
    try {
      const stats = await pc.getStats();
      let selectedPair: Record<string, unknown> | null = null;
      stats.forEach((report) => {
        if (report.type === "candidate-pair" && (report.selected || report.nominated)) {
          selectedPair = report as unknown as Record<string, unknown>;
        }
      });
      if (!selectedPair) return undefined;
      const localId = String((selectedPair as Record<string, unknown>).localCandidateId || "");
      let candidateType = "";
      stats.forEach((report) => {
        if (report.id === localId && report.type === "local-candidate") {
          candidateType = String((report as unknown as Record<string, unknown>).candidateType || "");
        }
      });
      if (candidateType === "relay") return "turn";
      if (candidateType === "srflx" || candidateType === "prflx") return "stun";
      if (candidateType === "host") return "lan";
    } catch {
      // Ignore browsers that restrict stats
    }
    return undefined;
  }

  async startConnection(peerId: string, role: "initiator" | "responder"): Promise<void> {
    this.close();
    this.peerId = peerId;
    this.setState("connecting");

    this.fallbackTimer = setTimeout(() => {
      if (this.peerId === peerId && !this.isDataChannelOpen()) {
        this.setState("relay");
      }
    }, 6500);

    if (typeof RTCPeerConnection === "undefined") {
      this.clearFallbackTimer();
      this.setState("relay");
      return;
    }

    const iceServers = await fetchIceServers();
    if (this.peerId !== peerId) return;

    const pc = new RTCPeerConnection({ iceServers });
    this.pc = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate && this.peerId === peerId) {
        this.callbacks.sendSignal("webrtc_ice", {
          target_device_id: peerId,
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (this.pc !== pc) return;
      if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
        if (!this.isDataChannelOpen()) {
          this.setState("relay");
        }
      }
    };

    pc.ondatachannel = (event) => {
      if (this.pc !== pc) return;
      this.attachDataChannel(event.channel);
    };

    if (role === "initiator") {
      const channel = pc.createDataChannel("clipmesh", { ordered: true });
      this.attachDataChannel(channel);
      try {
        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        this.callbacks.sendSignal("webrtc_offer", {
          target_device_id: peerId,
          sdp: offer,
        });
      } catch {
        this.setState("relay");
      }
    }
  }

  async handleOffer(fromDeviceId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.pc || this.peerId !== fromDeviceId) {
      await this.startConnection(fromDeviceId, "responder");
    }
    if (!this.pc) return;
    try {
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushCandidates();
      const answer = await this.pc.createAnswer();
      await this.pc.setLocalDescription(answer);
      this.callbacks.sendSignal("webrtc_answer", {
        target_device_id: fromDeviceId,
        sdp: answer,
      });
    } catch {
      this.setState("relay");
    }
  }

  async handleAnswer(fromDeviceId: string, sdp: RTCSessionDescriptionInit): Promise<void> {
    if (!this.pc || this.peerId !== fromDeviceId) return;
    try {
      await this.pc.setRemoteDescription(new RTCSessionDescription(sdp));
      await this.flushCandidates();
    } catch {
      this.setState("relay");
    }
  }

  async handleIceCandidate(fromDeviceId: string, candidate: RTCIceCandidateInit): Promise<void> {
    if (!this.pc || this.peerId !== fromDeviceId) return;
    if (this.pc.remoteDescription) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    } else {
      this.pendingCandidates.push(candidate);
    }
  }

  private async flushCandidates(): Promise<void> {
    if (!this.pc) return;
    const queued = [...this.pendingCandidates];
    this.pendingCandidates = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
      }
    }
  }

  private attachDataChannel(channel: RTCDataChannel): void {
    this.dc = channel;
    channel.binaryType = "arraybuffer";
    channel.bufferedAmountLowThreshold = BUFFER_THRESHOLD / 2;

    channel.onopen = () => {
      if (this.dc !== channel) return;
      this.clearFallbackTimer();
      this.setState("p2p");
      if (this.pc) {
        void this.detectSelectedRoute(this.pc).then((route) => {
          if (route && this.isDataChannelOpen()) {
            this.setState("p2p", route);
          }
        });
      }
    };

    channel.onclose = () => {
      if (this.dc !== channel) return;
      this.setState(this.peerId ? "relay" : "idle");
    };

    channel.onerror = () => {
      if (this.dc !== channel) return;
      this.setState("relay");
    };

    channel.onmessage = (event) => {
      if (typeof event.data === "string") {
        this.handleTextFrame(event.data);
      } else if (event.data instanceof ArrayBuffer) {
        this.handleBinaryChunk(event.data);
      }
    };
  }

  private handleTextFrame(raw: string): void {
    try {
      const msg = JSON.parse(raw) as { type: string; payload: Record<string, unknown> };
      if (!this.peerId) return;

      if (msg.type === "clip") {
        const clip = msg.payload as unknown as ClipItem;
        this.callbacks.onClipReceived(this.peerId, {
          ...clip,
          direction: "received",
          transport: "p2p",
        });
      } else if (msg.type === "file_meta") {
        const meta = msg.payload as {
          id: string;
          fileName: string;
          fileSize: number;
          mimeType: string;
          fromDeviceId: string;
          fromDeviceName: string;
        };
        this.incomingFiles.set(meta.id, {
          ...meta,
          receivedBytes: 0,
          chunks: [],
        });
        this.callbacks.onTransferProgress({
          id: meta.id,
          fileName: meta.fileName,
          fileSize: meta.fileSize,
          loaded: 0,
          direction: "receiving",
          peerId: this.peerId,
        });
      } else if (msg.type === "file_cancel") {
        const id = String(msg.payload.id || "");
        this.incomingFiles.delete(id);
        this.callbacks.onTransferProgress(null);
      } else if (msg.type === "file_end") {
        const id = String(msg.payload.id || "");
        const transfer = this.incomingFiles.get(id);
        if (!transfer) return;
        this.incomingFiles.delete(id);
        const blob = new Blob(transfer.chunks, {
          type: transfer.mimeType || "application/octet-stream",
        });
        const objectUrl = URL.createObjectURL(blob);
        const isImage = transfer.mimeType.startsWith("image/");
        this.callbacks.onTransferProgress(null);
        this.callbacks.onClipReceived(this.peerId, {
          id: transfer.id,
          kind: isImage ? "image" : "file",
          fileName: transfer.fileName,
          fileSize: transfer.fileSize,
          mimeType: transfer.mimeType,
          objectUrl,
          fromDeviceId: transfer.fromDeviceId,
          fromDeviceName: transfer.fromDeviceName,
          direction: "received",
          transport: "p2p",
          createdAt: new Date().toISOString(),
          hash: computeTextHash(`${transfer.fileName}:${transfer.fileSize}`),
        });
      }
    } catch {
      // Ignore malformed data channel frames
    }
  }

  private handleBinaryChunk(chunk: ArrayBuffer): void {
    const active = this.incomingFiles.values().next().value;
    if (!active || !this.peerId) return;
    active.chunks.push(chunk);
    active.receivedBytes += chunk.byteLength;
    this.callbacks.onTransferProgress({
      id: active.id,
      fileName: active.fileName,
      fileSize: active.fileSize,
      loaded: Math.min(active.fileSize, active.receivedBytes),
      direction: "receiving",
      peerId: this.peerId,
    });
  }

  sendClip(clip: ClipItem): boolean {
    if (!this.isDataChannelOpen() || !this.dc) return false;
    try {
      this.dc.send(JSON.stringify({ type: "clip", payload: clip }));
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Stream files using `File.slice()` in 64 KB chunks so large videos/archives
   * never load completely into memory.
   */
  async sendFile(
    file: File,
    fromDeviceId: string,
    fromDeviceName: string
  ): Promise<ClipItem | null> {
    if (!this.isDataChannelOpen() || !this.dc || !this.peerId) return null;
    const channel = this.dc;
    const transferId = createClipId();
    this.activeSendId = transferId;
    this.sendCancelled = false;

    channel.send(
      JSON.stringify({
        type: "file_meta",
        payload: {
          id: transferId,
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || "application/octet-stream",
          fromDeviceId,
          fromDeviceName,
        },
      })
    );

    let offset = 0;
    while (offset < file.size) {
      if (this.sendCancelled || channel.readyState !== "open") {
        this.activeSendId = null;
        this.callbacks.onTransferProgress(null);
        return null;
      }

      if (channel.bufferedAmount > BUFFER_THRESHOLD) {
        await new Promise<void>((resolve) => {
          const handler = () => {
            channel.removeEventListener("bufferedamountlow", handler);
            resolve();
          };
          channel.addEventListener("bufferedamountlow", handler);
        });
      }

      const end = Math.min(offset + CHUNK_SIZE, file.size);
      const chunkBuffer = await file.slice(offset, end).arrayBuffer();
      if (this.sendCancelled || channel.readyState !== "open") {
        this.activeSendId = null;
        this.callbacks.onTransferProgress(null);
        return null;
      }
      channel.send(chunkBuffer);
      offset = end;
      this.callbacks.onTransferProgress({
        id: transferId,
        fileName: file.name,
        fileSize: file.size,
        loaded: offset,
        direction: "sending",
        peerId: this.peerId,
      });
    }

    channel.send(JSON.stringify({ type: "file_end", payload: { id: transferId } }));
    this.activeSendId = null;
    this.callbacks.onTransferProgress(null);

    const isImage = (file.type || "").startsWith("image/");
    const objectUrl = URL.createObjectURL(file);
    return {
      id: transferId,
      kind: isImage ? "image" : "file",
      fileName: file.name,
      fileSize: file.size,
      mimeType: file.type || "application/octet-stream",
      objectUrl,
      fromDeviceId,
      fromDeviceName,
      toDeviceId: this.peerId,
      direction: "sent",
      transport: "p2p",
      createdAt: new Date().toISOString(),
      hash: computeTextHash(`${file.name}:${file.size}`),
    };
  }

  close(): void {
    this.clearFallbackTimer();
    this.activeSendId = null;
    this.sendCancelled = true;
    this.incomingFiles.clear();
    this.pendingCandidates = [];
    if (this.dc) {
      try {
        this.dc.close();
      } catch {
        // Ignore
      }
      this.dc = null;
    }
    if (this.pc) {
      try {
        this.pc.close();
      } catch {
        // Ignore
      }
      this.pc = null;
    }
    const previousPeer = this.peerId;
    this.peerId = null;
    this.state = "idle";
    if (previousPeer) {
      this.callbacks.onStateChange(previousPeer, "idle");
    }
  }
}
