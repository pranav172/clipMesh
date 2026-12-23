"use client";

import { useState } from "react";
import { Check, Copy, Pencil, QrCode, ShieldCheck } from "lucide-react";
import type {
  ClipItem,
  DiscoveredDevice,
  LocalDeviceProfile,
  ServerConnectionState,
} from "@/types/clipmesh";
import { DeviceAvatar } from "./DeviceBadge";
import { formatRelativeTime } from "@/lib/protocol";
import { writeClipboardTextSafely } from "@/lib/clipboard";

interface RadarDiscoveryProps {
  me: LocalDeviceProfile;
  devices: DiscoveredDevice[];
  history: ClipItem[];
  serverState: ServerConnectionState;
  pairPin: string | null;
  pendingTargetId: string | null;
  trustedIds: string[];
  discoveryEnabled: boolean;
  onToggleDiscovery: () => void;
  onConnectDevice: (device: DiscoveredDevice) => void;
  onRenameSelf: (name: string) => void;
  onOpenPairModal: (initialTab?: "show" | "enter") => void;
  onOpenHistory: () => void;
}

export function RadarDiscovery({
  me,
  devices,
  history,
  serverState,
  pairPin,
  pendingTargetId,
  trustedIds,
  discoveryEnabled,
  onToggleDiscovery,
  onConnectDevice,
  onRenameSelf,
  onOpenPairModal,
  onOpenHistory,
}: RadarDiscoveryProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(me.name);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const commitName = () => {
    const cleaned = draftName.trim();
    if (cleaned && cleaned !== me.name) {
      onRenameSelf(cleaned);
    } else {
      setDraftName(me.name);
    }
    setEditing(false);
  };

  const formattedPin = pairPin ? `${pairPin.slice(0, 3)} ${pairPin.slice(3)}` : "--- ---";
  const isActivelyScanning = discoveryEnabled && serverState === "online";

  const copyRecent = async (item: ClipItem) => {
    if (!item.text) return;
    const ok = await writeClipboardTextSafely(item.text);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1600);
    }
  };

  return (
    <section className="safe-area-x mx-auto flex w-full max-w-3xl flex-col gap-6 pb-14 pt-6 sm:px-8 sm:pt-8">
      {/* Top heading + subtle Swiss radar */}
      <div className="flex flex-col justify-between gap-5 border-b border-[var(--border)] pb-6 sm:flex-row sm:items-center">
        <div className="min-w-0">
          <p className="tech-label text-[var(--fg-muted)]">
            {serverState === "offline"
              ? "SIGNAL SERVER UNREACHABLE"
              : serverState !== "online"
              ? "CONNECTING TO SIGNAL SERVER…"
              : !discoveryEnabled
              ? "DISCOVERY PAUSED"
              : devices.length > 0
              ? `${String(devices.length).padStart(2, "0")} ${devices.length === 1 ? "DEVICE" : "DEVICES"} AVAILABLE`
              : "LISTENING ON NETWORK"}
          </p>
          <h1 className="mt-1 text-[24px] font-semibold leading-tight tracking-[-0.02em] text-[var(--fg)]">
            Nearby devices
          </h1>
          <p className="mt-1.5 text-[14px] text-[var(--fg-muted)]">
            {discoveryEnabled
              ? "Open ClipMesh on your phone or another computer to connect & sync."
              : "Resume discovery to scan for devices on your network."}
          </p>

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenPairModal("show")}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3.5 text-[12px] font-mono font-medium uppercase tracking-[0.05em] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] sm:min-h-[34px]"
            >
              <QrCode className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              Show QR Code
            </button>
            <button
              type="button"
              onClick={() => onOpenPairModal("enter")}
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[12px] font-mono font-medium uppercase tracking-[0.05em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[34px]"
            >
              Enter Code
            </button>
            <button
              type="button"
              onClick={onToggleDiscovery}
              aria-pressed={discoveryEnabled}
              className="inline-flex min-h-[40px] items-center rounded-[4px] border border-[var(--border)] bg-transparent px-3 text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)] sm:min-h-[34px] lg:hidden"
            >
              {discoveryEnabled ? "Pause Scan" : "Resume Scan"}
            </button>
          </div>
        </div>

        {/* Restrained geometric 1px radar indicator */}
        <div
          className="relative flex h-24 w-24 shrink-0 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)]"
          aria-hidden="true"
        >
          <span className="absolute h-20 w-20 rounded-full border border-[var(--border)]" />
          <span className="absolute h-12 w-12 rounded-full border border-[var(--border)]" />
          <span className="absolute h-px w-full bg-[var(--border)]" />
          <span className="absolute h-full w-px bg-[var(--border)]" />
          <span
            className={`radar-pulse absolute left-1/2 top-1/2 h-12 w-12 rounded-full border border-[var(--accent)] ${
              isActivelyScanning ? "" : "radar-paused"
            }`}
          />
          <span
            className={`radar-pulse-delay absolute left-1/2 top-1/2 h-12 w-12 rounded-full border border-[var(--accent)] ${
              isActivelyScanning ? "" : "radar-paused"
            }`}
          />
          <span
            className={`relative z-10 h-2 w-2 rounded-[1px] ${
              serverState === "offline"
                ? "bg-[var(--danger)]"
                : devices.length > 0
                ? "bg-[var(--online)]"
                : isActivelyScanning
                ? "bg-[var(--accent)]"
                : "bg-[var(--fg-muted)]"
            }`}
          />
        </div>
      </div>

      {/* Mobile-only compact identity row (desktop shows this in left sidebar) */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 lg:hidden">
        <div className="flex min-w-0 items-center gap-2.5">
          <DeviceAvatar type={me.device_type} status="self" />
          <div className="min-w-0">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="flex items-center gap-1.5"
              >
                <label htmlFor="mobile-device-name" className="sr-only">
                  Device Name
                </label>
                <input
                  id="mobile-device-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitName}
                  maxLength={48}
                  spellCheck={false}
                  autoFocus
                  className="h-8 w-40 rounded-[4px] border border-[var(--accent)] bg-[var(--bg)] px-2 text-base font-medium text-[var(--fg)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] bg-[var(--accent)] text-[var(--accent-fg)]"
                  aria-label="Save Device Name"
                >
                  <Check className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftName(me.name);
                  setEditing(true);
                }}
                className="inline-flex items-center gap-1.5 text-[13px] font-medium text-[var(--fg)]"
              >
                <span className="truncate">{me.name}</span>
                <Pencil className="h-3 w-3 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
              </button>
            )}
            <p translate="no" className="tech-label text-[var(--fg-muted)]">
              {me.os} / {me.browser}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => onOpenPairModal("show")}
          className="rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[12px] font-medium tabular-nums tracking-[0.1em] text-[var(--fg)]"
        >
          {formattedPin}
        </button>
      </div>

      {/* Device table/rows */}
      <div className="overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2">
          <span className="tech-label text-[var(--fg-muted)]">
            Detected Devices — {String(devices.length).padStart(2, "0")}
          </span>
          <span className="tech-label text-[var(--fg-muted)]">Action</span>
        </div>

        {devices.length === 0 ? (
          <div className="px-4 py-8 text-center">
            <p className="text-[14px] font-medium text-[var(--fg)]">
              {discoveryEnabled
                ? "Looking for devices on your network…"
                : "Discovery is turned off."}
            </p>
            <p className="mx-auto mt-1 max-w-md text-[13px] text-[var(--fg-muted)]">
              Same-network devices appear here automatically. Across different networks, use your
              6-digit pairing code or QR link.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {devices.map((device) => {
              const isRequesting = pendingTargetId === device.id;
              const isTrusted = trustedIds.includes(device.id) || device.network_hint === "trusted";
              return (
                <li key={device.id} className="flex min-h-[60px] items-center justify-between gap-3 px-4 py-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <DeviceAvatar
                      type={device.device_type}
                      size="md"
                      status={device.paired ? "paired" : "online"}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[14px] font-medium text-[var(--fg)]">
                          {device.name}
                        </span>
                        {isTrusted && (
                          <span className="tech-label inline-flex items-center gap-1 rounded-[3px] border border-[var(--online)]/40 bg-[var(--online-soft)] px-1.5 py-0.5 text-[var(--online)]">
                            <ShieldCheck className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                            Trusted
                          </span>
                        )}
                      </div>
                      <p translate="no" className="tech-label mt-0.5 truncate text-[var(--fg-muted)]">
                        {device.os} / {device.browser}
                        {device.network_hint === "nearby" ? " / Same Network" : ""}
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onConnectDevice(device)}
                    disabled={isRequesting}
                    className={`inline-flex min-h-[38px] shrink-0 items-center rounded-[4px] border px-3.5 text-[11px] font-mono font-medium uppercase tracking-[0.06em] transition-colors sm:min-h-[32px] ${
                      device.paired
                        ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)] hover:bg-[var(--online)] hover:text-[var(--surface)]"
                        : isRequesting
                        ? "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg-muted)]"
                        : "border-[var(--fg)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                    }`}
                  >
                    {device.paired ? "Open" : isRequesting ? "Waiting…" : "Connect"}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Recent Local Clipboard History (so the screen is immediately useful even unpaired) */}
      {history.length > 0 && (
        <div className="overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface)]">
          <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2">
            <span className="tech-label text-[var(--fg-muted)]">
              Recent Local Clips — {String(Math.min(history.length, 5)).padStart(2, "0")}
            </span>
            <button
              type="button"
              onClick={onOpenHistory}
              className="tech-label text-[var(--fg-secondary)] hover:text-[var(--accent)] hover:underline"
            >
              View All ({history.length})
            </button>
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {history.slice(0, 5).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-3 px-4 py-2.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] text-[var(--fg)]">
                    {item.text || item.fileName}
                  </p>
                  <p className="tech-label mt-0.5 text-[var(--fg-muted)]">
                    {item.kind} / {formatRelativeTime(item.createdAt)}
                  </p>
                </div>
                {item.text && (
                  <button
                    type="button"
                    onClick={() => copyRecent(item)}
                    className="inline-flex min-h-[30px] shrink-0 items-center gap-1 rounded-[4px] border border-[var(--border)] px-2 text-[11px] font-mono uppercase tracking-[0.05em] text-[var(--fg-secondary)] hover:border-[var(--fg)] hover:text-[var(--fg)]"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-3 w-3 text-[var(--online)]" strokeWidth={1.5} aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                        Copy
                      </>
                    )}
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Honest spec footer line */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-4 text-[12px] text-[var(--fg-muted)]">
        <span>Auto-sync works while this tab is focused. Paste anytime with Ctrl&nbsp;+&nbsp;V / ⌘&nbsp;+&nbsp;V.</span>
        <span className="tech-label">WebRTC / ECDH P-256</span>
      </div>
    </section>
  );
}
