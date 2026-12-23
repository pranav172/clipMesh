export type DeviceType = "desktop" | "laptop" | "phone" | "tablet" | "unknown";

export interface LocalDeviceProfile {
  id: string;
  name: string;
  os: string;
  browser: string;
  device_type: DeviceType;
  avatar_color: string;
  trusted_ids: string[];
}

export interface DiscoveredDevice {
  id: string;
  name: string;
  os: string;
  browser: string;
  device_type: DeviceType;
  avatar_color: string;
  network_hint: "nearby" | "code" | "trusted";
  paired: boolean;
  connected_at: string;
}

export interface PairingRequestState {
  requestId: string;
  direction: "incoming" | "outgoing";
  device: DiscoveredDevice;
  verificationCode: string;
  via: "nearby" | "pin" | "qr" | "trusted";
}

export type ClipKind = "text" | "link" | "image" | "file";
export type TransportType = "p2p" | "relay" | "local";

export interface ClipItem {
  id: string;
  kind: ClipKind;
  text?: string;
  fileName?: string;
  fileSize?: number;
  mimeType?: string;
  dataUrl?: string; // Preview/data for images or small files
  objectUrl?: string; // Blob URL for large P2P files (session-only)
  fromDeviceId: string;
  fromDeviceName: string;
  toDeviceId?: string;
  direction: "sent" | "received";
  transport: TransportType;
  createdAt: string;
  hash: string;
}

export interface TransferProgress {
  id: string;
  fileName: string;
  fileSize: number;
  loaded: number;
  direction: "sending" | "receiving";
  peerId: string;
}

export type ServerConnectionState =
  | "connecting"
  | "online"
  | "reconnecting"
  | "offline";

export type PeerChannelState =
  | "idle"
  | "connecting"
  | "p2p"
  | "relay"
  | "failed";

export type P2PRoute = "lan" | "stun" | "turn" | undefined;

export interface ToastItem {
  id: string;
  title: string;
  description?: string;
  tone: "info" | "success" | "warning" | "danger";
  actionLabel?: string;
  onAction?: () => void;
}

export interface WSMessage {
  type: string;
  payload: Record<string, unknown>;
}
