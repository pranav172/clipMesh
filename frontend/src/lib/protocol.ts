import type { ClipItem, ClipKind } from "@/types/clipmesh";

export function createClipId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `clip-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

export function computeTextHash(text: string): string {
  // Fast FNV-1a 32-bit hash for instant duplicate/loop suppression
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16);
}

export function isLikelyUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export function classifyTextKind(text: string): ClipKind {
  return isLikelyUrl(text) ? "link" : "text";
}

export function formatBytes(bytes: number | undefined): string {
  if (!bytes || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value >= 10 || idx === 0 ? value.toFixed(0) : value.toFixed(1)} ${units[idx]}`;
}

export function formatRelativeTime(isoDate: string): string {
  const diffSeconds = Math.max(0, Math.floor((Date.now() - new Date(isoDate).getTime()) / 1000));
  if (diffSeconds < 10) return "Just now";
  if (diffSeconds < 60) return `${diffSeconds}s ago`;
  const mins = Math.floor(diffSeconds / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(isoDate).toLocaleDateString();
}

export function serializeHistoryForStorage(items: ClipItem[]): string {
  // Persist up to 60 recent items without massive binary blobs
  const trimmed = items
    .slice(0, 60)
    .map((item) => {
      if (item.objectUrl && !item.dataUrl) {
        return { ...item, objectUrl: undefined };
      }
      if (item.dataUrl && item.dataUrl.length > 350_000) {
        return { ...item, dataUrl: undefined };
      }
      return item;
    });
  return JSON.stringify(trimmed);
}

export function buildTextClipPayload(
  text: string,
  fromDeviceId: string,
  fromDeviceName: string,
  toDeviceId: string,
  transport: "p2p" | "relay"
): ClipItem {
  return {
    id: createClipId(),
    kind: classifyTextKind(text),
    text,
    fromDeviceId,
    fromDeviceName,
    toDeviceId,
    direction: "sent",
    transport,
    createdAt: new Date().toISOString(),
    hash: computeTextHash(text),
  };
}
