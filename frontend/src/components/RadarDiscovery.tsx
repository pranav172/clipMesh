"use client";

import { useState } from "react";
import {
  ArrowUpRight,
  Check,
  Copy,
  Pencil,
  QrCode,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import type {
  ClipItem,
  DiscoveredDevice,
  LocalDeviceProfile,
  ServerConnectionState,
} from "@/types/clipmesh";
import { DeviceAvatar, DeviceIcon } from "./DeviceBadge";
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
  onReconnect: () => void;
}

const DOT_POSITIONS = [
  { x: 158, y: 66 },
  { x: 64, y: 152 },
  { x: 174, y: 158 },
  { x: 58, y: 78 },
];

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
  onReconnect,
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

  const radarCaption =
    serverState === "offline"
      ? "DISCOVERY OFFLINE"
      : serverState === "reconnecting"
      ? "RECONNECTING TO SERVER…"
      : serverState === "connecting"
      ? "CONNECTING TO SERVER…"
      : !discoveryEnabled
      ? "DISCOVERY PAUSED"
      : devices.length > 0
      ? `${String(devices.length).padStart(2, "0")} ${devices.length === 1 ? "PEER" : "PEERS"} NEARBY`
      : "SCANNING FOR PEERS";

  return (
    <section className="safe-area-x mx-auto flex w-full max-w-[640px] flex-col gap-8 pb-12 pt-8 sm:gap-8 sm:pt-12">
      {/* Heading block */}
      <div className="text-center">
        <h1 className="text-[32px] font-semibold leading-[1.15] tracking-[-0.03em] text-[var(--fg)]">
          Nearby devices
        </h1>
        <p className="mt-2 text-[16px] leading-[1.55] text-[var(--fg-secondary)]">
          Looking for devices on your network.
        </p>
      </div>

      {/* Centered neutral radar with orange sweep & real peer dots */}
      <div className="flex flex-col items-center gap-4">
        <div
          className="relative flex h-[220px] w-[220px] items-center justify-center"
          role="img"
          aria-label={radarCaption}
        >
          {/* Live orange radar sweep as its own full-size layer so it always pivots at exact center (110, 110) */}
          {isActivelyScanning && (
            <svg
              viewBox="0 0 220 220"
              className="radar-sweep-arm pointer-events-none absolute inset-0 h-full w-full"
              fill="none"
              aria-hidden="true"
            >
              <defs>
                <linearGradient id="clipmesh-sweep" x1="110" y1="30" x2="182" y2="38" gradientUnits="userSpaceOnUse">
                  <stop offset="0%" stopColor="#D94F26" stopOpacity="0.22" />
                  <stop offset="100%" stopColor="#D94F26" stopOpacity="0" />
                </linearGradient>
              </defs>
              <path
                d="M110 110 L110 8 A102 102 0 0 1 182.12 37.88 Z"
                fill="url(#clipmesh-sweep)"
              />
              <line
                x1="110"
                y1="110"
                x2="110"
                y2="8"
                stroke="#D94F26"
                strokeOpacity="0.55"
                strokeWidth="1.5"
                strokeLinecap="round"
              />
            </svg>
          )}

          <svg viewBox="0 0 220 220" className="h-full w-full" fill="none">
            {/* Subtle neutral concentric rings (no blue) */}
            <circle cx="110" cy="110" r="102" stroke="var(--border)" strokeWidth="1.5" />
            <circle cx="110" cy="110" r="72" stroke="var(--border)" strokeWidth="1.5" />
            <circle cx="110" cy="110" r="44" stroke="var(--border)" strokeWidth="1.5" />

            {/* Orange dots for discovered devices */}
            {devices.slice(0, DOT_POSITIONS.length).map((device, idx) => {
              const pos = DOT_POSITIONS[idx];
              return (
                <g key={device.id}>
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="9"
                    fill="#D94F26"
                    fillOpacity="0.16"
                    className={isActivelyScanning ? "radar-dot-ping" : ""}
                    style={{ transformOrigin: `${pos.x}px ${pos.y}px` }}
                  />
                  <circle
                    cx={pos.x}
                    cy={pos.y}
                    r="4.5"
                    fill={device.paired ? "var(--online)" : "#D94F26"}
                  />
                </g>
              );
            })}
          </svg>

          {/* Center self device tile */}
          <div className="absolute flex h-12 w-12 items-center justify-center rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg)]">
            <DeviceIcon type={me.device_type} className="h-5 w-5" />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-center gap-3">
          <span
            aria-live="polite"
            className="tech-label text-[var(--fg-secondary)]"
          >
            {radarCaption}
          </span>
          {serverState === "offline" && (
            <button
              type="button"
              onClick={onReconnect}
              className="inline-flex min-h-[32px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[12px] font-mono uppercase tracking-[0.04em] text-[var(--accent)] hover:border-[var(--accent)]"
            >
              <RefreshCw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
              Retry
            </button>
          )}
        </div>
      </div>

      {/* Primary Actionable Content: Available Devices */}
      <div className="border-t border-[var(--border)] pt-6">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="tech-label text-[var(--fg-secondary)]">
            Available Devices ({String(devices.length).padStart(2, "0")})
          </h2>
          <button
            type="button"
            onClick={onToggleDiscovery}
            aria-pressed={discoveryEnabled}
            className="tech-label text-[var(--fg-secondary)] transition-colors hover:text-[var(--accent)]"
          >
            {discoveryEnabled ? "Pause Scan" : "Resume Scan"}
          </button>
        </div>

        {devices.length === 0 ? (
          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-6 py-8 text-center">
            <p className="text-[16px] font-medium text-[var(--fg)]">
              {serverState !== "online"
                ? "Connecting to signaling server…"
                : discoveryEnabled
                ? "No other devices found yet"
                : "Discovery is paused"}
            </p>
            <p className="mx-auto mt-2 max-w-[440px] text-[14px] leading-[1.5] text-[var(--fg-secondary)]">
              {serverState !== "online"
                ? "If this is your first visit in a while, the free server may take 15–30 seconds to wake up."
                : "Open ClipMesh on your phone or another laptop to appear here automatically, or pair with a 6-digit code."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
            {devices.map((device) => {
              const isRequesting = pendingTargetId === device.id;
              const isTrusted = trustedIds.includes(device.id) || device.network_hint === "trusted";
              return (
                <li
                  key={device.id}
                  className="flex flex-wrap items-center justify-between gap-4 px-4 py-4 sm:px-5"
                >
                  <div className="flex min-w-0 items-center gap-3.5">
                    <DeviceAvatar
                      type={device.device_type}
                      size="md"
                      status={device.paired ? "paired" : "online"}
                    />
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[17px] font-semibold tracking-[-0.015em] text-[var(--fg)]">
                          {device.name}
                        </span>
                        {isTrusted && (
                          <span className="inline-flex items-center gap-1 rounded-[4px] bg-[var(--online-soft)] px-1.5 py-0.5 font-mono text-[11px] font-medium uppercase tracking-[0.04em] text-[var(--online)]">
                            <ShieldCheck className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                            Trusted
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-[14px] text-[var(--fg-secondary)]">
                        <span translate="no">
                          {device.os} · {device.browser}
                        </span>
                        {" · "}
                        {device.paired
                          ? "Connected"
                          : isRequesting
                          ? "Waiting…"
                          : device.network_hint === "nearby"
                          ? "Available"
                          : "Code"}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onConnectDevice(device)}
                    disabled={isRequesting}
                    className={`inline-flex min-h-[44px] w-full shrink-0 items-center justify-center gap-1.5 rounded-[6px] px-5 text-[14px] font-medium transition-colors active:translate-y-px sm:w-auto ${
                      device.paired
                        ? "border border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)] hover:bg-[var(--online)] hover:text-[#FBFAF6]"
                        : isRequesting
                        ? "border border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg-secondary)]"
                        : "bg-[var(--fg)] text-[var(--bg)] hover:bg-[var(--accent)] hover:text-[var(--accent-fg)]"
                    }`}
                  >
                    <span>{device.paired ? "Open" : isRequesting ? "Waiting…" : "Connect"}</span>
                    {!isRequesting && (
                      <ArrowUpRight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Primary action buttons (≥44px tall) */}
      <div className="grid gap-3 sm:grid-cols-2">
        <button
          type="button"
          onClick={() => onOpenPairModal("show")}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[6px] bg-[var(--accent)] px-5 text-[15px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] active:translate-y-px"
        >
          <QrCode className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          Pair with QR Code
        </button>
        <button
          type="button"
          onClick={() => onOpenPairModal("enter")}
          className="inline-flex min-h-[48px] items-center justify-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-5 text-[15px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
        >
          Pair with 6-digit code
        </button>
      </div>

      {/* Compact "This Device" metadata bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-4 py-3.5 sm:px-5">
        <div className="flex min-w-0 items-center gap-3">
          <DeviceAvatar type={me.device_type} size="sm" status="self" />
          <div className="min-w-0">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="flex items-center gap-2"
              >
                <label htmlFor="self-device-name" className="sr-only">
                  Device Name
                </label>
                <input
                  id="self-device-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitName}
                  maxLength={48}
                  spellCheck={false}
                  autoFocus
                  className="h-9 w-44 rounded-[6px] border border-[var(--accent)] bg-[var(--bg)] px-2.5 text-[16px] font-medium text-[var(--fg)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-[6px] bg-[var(--accent)] text-[var(--accent-fg)]"
                  aria-label="Save Name"
                >
                  <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setDraftName(me.name);
                  setEditing(true);
                }}
                className="group inline-flex items-center gap-1.5 text-[15px] font-semibold text-[var(--fg)] hover:text-[var(--accent)]"
                aria-label={`Rename ${me.name}`}
              >
                <span className="truncate">{me.name}</span>
                <Pencil
                  className="h-3.5 w-3.5 text-[var(--fg-secondary)] opacity-60 transition-opacity group-hover:opacity-100"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            )}
            <p translate="no" className="text-[13px] text-[var(--fg-secondary)]">
              {me.os} · {me.browser} · This device
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => onOpenPairModal("show")}
          className="inline-flex min-h-[38px] items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-3 font-mono text-[13px] font-medium tabular-nums tracking-[0.1em] text-[var(--fg)] transition-colors hover:border-[var(--fg)]"
          title="Open QR Code"
        >
          <span translate="no">{formattedPin}</span>
        </button>
      </div>

      {/* Recent local clips (if any) */}
      {history.length > 0 && (
        <div className="border-t border-[var(--border)] pt-6">
          <div className="mb-3 flex items-center justify-between">
            <h2 className="tech-label text-[var(--fg-secondary)]">Recent Clips</h2>
            <button
              type="button"
              onClick={onOpenHistory}
              className="text-[14px] font-medium text-[var(--accent)] hover:underline"
            >
              View all ({history.length})
            </button>
          </div>
          <ul className="divide-y divide-[var(--border)] rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
            {history.slice(0, 3).map((item) => (
              <li key={item.id} className="flex items-center justify-between gap-4 px-4 py-3.5">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[15px] text-[var(--fg)]">
                    {item.text || item.fileName}
                  </p>
                  <p className="mt-0.5 text-[13px] text-[var(--fg-secondary)]">
                    {item.kind} · {formatRelativeTime(item.createdAt)}
                  </p>
                </div>
                {item.text && (
                  <button
                    type="button"
                    onClick={() => copyRecent(item)}
                    className="inline-flex min-h-[44px] shrink-0 items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-3.5 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[38px]"
                  >
                    {copiedId === item.id ? (
                      <>
                        <Check className="h-4 w-4 text-[var(--online)]" strokeWidth={1.75} aria-hidden="true" />
                        Copied
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
    </section>
  );
}
