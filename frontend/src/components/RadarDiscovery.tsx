"use client";

import { useState } from "react";
import {
  ArrowRight,
  Check,
  Pause,
  Pencil,
  Play,
  QrCode,
  ShieldCheck,
  Sparkles,
  Wifi,
} from "lucide-react";
import type {
  DiscoveredDevice,
  LocalDeviceProfile,
  ServerConnectionState,
} from "@/types/clipmesh";
import { DeviceAvatar } from "./DeviceBadge";

interface RadarDiscoveryProps {
  me: LocalDeviceProfile;
  devices: DiscoveredDevice[];
  serverState: ServerConnectionState;
  pairPin: string | null;
  pendingTargetId: string | null;
  trustedIds: string[];
  onConnectDevice: (device: DiscoveredDevice) => void;
  onRenameSelf: (name: string) => void;
  onOpenPairModal: (initialTab?: "show" | "enter") => void;
}

export function RadarDiscovery({
  me,
  devices,
  serverState,
  pairPin,
  pendingTargetId,
  trustedIds,
  onConnectDevice,
  onRenameSelf,
  onOpenPairModal,
}: RadarDiscoveryProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(me.name);
  const [radarPaused, setRadarPaused] = useState(false);

  const commitName = () => {
    const cleaned = draftName.trim();
    if (cleaned && cleaned !== me.name) {
      onRenameSelf(cleaned);
    } else {
      setDraftName(me.name);
    }
    setEditing(false);
  };

  const formattedPin = pairPin ? `${pairPin.slice(0, 3)} ${pairPin.slice(3)}` : "••• •••";

  return (
    <section className="safe-area-x mx-auto flex w-full max-w-4xl flex-col items-center pb-14 pt-6 sm:px-6 sm:pt-10">
      {/* Self Identity & Radar focal point */}
      <div className="relative flex flex-col items-center text-center">
        <div className="relative mb-5 flex h-28 w-28 items-center justify-center">
          <div
            className={`radar-ring pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 rounded-full border border-[var(--accent)]/35 bg-[var(--accent)]/5 ${
              radarPaused ? "radar-paused" : ""
            }`}
            aria-hidden="true"
          />
          <div
            className={`radar-ring-delay pointer-events-none absolute left-1/2 top-1/2 h-24 w-24 rounded-full border border-[var(--accent)]/25 bg-[var(--accent)]/5 ${
              radarPaused ? "radar-paused" : ""
            }`}
            aria-hidden="true"
          />
          <div className="relative z-10 rounded-[22px] bg-[var(--surface)] p-2 shadow-[var(--shadow-md)] ring-1 ring-[var(--border)]">
            <DeviceAvatar type={me.device_type} color={me.avatar_color} size="lg" />
          </div>
          {/* Pause/Resume control for continuous >5s ambient animation */}
          <button
            type="button"
            onClick={() => setRadarPaused((prev) => !prev)}
            className="absolute -bottom-1 -right-2 z-20 inline-flex h-8 w-8 items-center justify-center rounded-full border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg-muted)] shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            aria-label={radarPaused ? "Resume Discovery Pulse" : "Pause Discovery Pulse"}
            title={radarPaused ? "Resume Pulse" : "Pause Pulse"}
          >
            {radarPaused ? (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <Pause className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        </div>

        {/* Inline rename for self device */}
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
              name="deviceName"
              type="text"
              value={draftName}
              onChange={(e) => setDraftName(e.target.value)}
              onBlur={commitName}
              maxLength={48}
              spellCheck={false}
              autoFocus
              className="h-10 rounded-xl border border-[var(--accent)] bg-[var(--surface)] px-3 text-center text-base font-semibold text-[var(--fg)] shadow-[var(--shadow-sm)] focus:outline-none sm:h-9 sm:text-sm"
            />
            <button
              type="submit"
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--accent)] text-white transition-colors hover:bg-[var(--accent-hover)] sm:h-9 sm:w-9"
              aria-label="Save Device Name"
            >
              <Check className="h-4 w-4" aria-hidden="true" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => {
              setDraftName(me.name);
              setEditing(true);
            }}
            className="group inline-flex min-h-[40px] items-center gap-1.5 rounded-xl px-2.5 py-1 text-lg font-semibold tracking-tight text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
            aria-label={`Rename ${me.name}`}
          >
            <span>{me.name}</span>
            <Pencil
              className="h-3.5 w-3.5 text-[var(--fg-muted)] opacity-60 transition-opacity group-hover:opacity-100"
              aria-hidden="true"
            />
          </button>
        )}

        <p className="mt-1 text-sm text-[var(--fg-muted)]">
          <span translate="no">
            {me.os} · {me.browser}
          </span>
          <span className="mx-2 text-[var(--border-strong)]" aria-hidden="true">
            •
          </span>
          <span className="inline-flex items-center gap-1.5" aria-live="polite">
            {serverState === "online" ? (
              <>
                <Wifi className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
                Discovering nearby devices…
              </>
            ) : serverState === "offline" ? (
              "Offline — tap Retry Connection to scan again."
            ) : (
              "Connecting to discovery server…"
            )}
          </span>
        </p>

        {/* Quick PIN pill & Enter Code trigger */}
        <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => onOpenPairModal("show")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-full border border-[var(--border)] bg-[var(--surface)] px-4 text-xs font-medium text-[var(--fg-secondary)] shadow-[var(--shadow-sm)] transition-[border-color,color,background-color] hover:border-[var(--accent)]/40 hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:min-h-[40px]"
          >
            <QrCode className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
            <span>Your Code:</span>
            <span
              translate="no"
              className="tabular-nums font-mono text-sm font-semibold tracking-wider text-[var(--fg)]"
            >
              {formattedPin}
            </span>
          </button>
          <button
            type="button"
            onClick={() => onOpenPairModal("enter")}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-full bg-[var(--surface-muted)] px-4 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-hover)] sm:min-h-[40px]"
          >
            Enter Code
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Nearby Devices Grid */}
      <div className="mt-10 w-full">
        <div className="mb-3 flex items-center justify-between gap-2 px-1">
          <h2 className="tabular-nums text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Available Devices ({devices.length})
          </h2>
          {devices.length > 0 && (
            <span className="text-xs text-[var(--fg-muted)]">Select a device to connect</span>
          )}
        </div>

        {devices.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/80 p-8 text-center shadow-[var(--shadow-sm)] sm:p-10">
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--accent-soft)] text-[var(--accent)]">
              <Sparkles className="h-5 w-5" aria-hidden="true" />
            </div>
            <h3 className="text-base font-semibold text-[var(--fg)]">
              Ready to Pair — No App Required
            </h3>
            <p className="mx-auto mt-1.5 max-w-md text-sm leading-relaxed text-[var(--fg-muted)]">
              Open <span translate="no">ClipMesh</span> on your phone, tablet, or laptop. Devices on
              the same network appear here automatically, or scan your QR code from anywhere.
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => onOpenPairModal("show")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-5 text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                <QrCode className="h-4 w-4" aria-hidden="true" />
                Show QR Code
              </button>
              <button
                type="button"
                onClick={() => onOpenPairModal("enter")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-5 text-sm font-medium text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                Enter 6-Digit Code
              </button>
            </div>
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            {devices.map((device) => {
              const isRequesting = pendingTargetId === device.id;
              const isTrusted = trustedIds.includes(device.id) || device.network_hint === "trusted";
              return (
                <button
                  key={device.id}
                  type="button"
                  onClick={() => onConnectDevice(device)}
                  disabled={isRequesting}
                  className="group flex min-h-[84px] w-full items-center gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 text-left shadow-[var(--shadow-sm)] transition-[transform,box-shadow,border-color,opacity] duration-150 hover:-translate-y-0.5 hover:border-[var(--accent)]/50 hover:shadow-[var(--shadow-md)] active:translate-y-0 disabled:opacity-75"
                >
                  <DeviceAvatar
                    type={device.device_type}
                    color={device.avatar_color}
                    size="md"
                    onlineDot={device.paired ? "paired" : "online"}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="truncate text-sm font-semibold text-[var(--fg)]">
                        {device.name}
                      </span>
                      {isTrusted && (
                        <span className="inline-flex items-center gap-1 rounded-full bg-[var(--success-soft)] px-2 py-0.5 text-[10px] font-semibold text-[var(--success)]">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          Trusted
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-xs text-[var(--fg-muted)]">
                      <span translate="no">
                        {device.os} · {device.browser}
                      </span>
                      {device.network_hint === "nearby" && " · Same Network"}
                    </p>
                  </div>
                  <span
                    className={`inline-flex min-h-[36px] shrink-0 items-center rounded-xl px-3.5 text-xs font-semibold transition-colors ${
                      device.paired
                        ? "bg-[var(--success-soft)] text-[var(--success)]"
                        : isRequesting
                        ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                        : "bg-[var(--accent-soft)] text-[var(--accent)] group-hover:bg-[var(--accent)] group-hover:text-white"
                    }`}
                  >
                    {device.paired ? "Open" : isRequesting ? "Waiting…" : "Connect"}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Clear, scannable capability summary */}
      <div className="mt-8 grid w-full gap-3 text-xs text-[var(--fg-muted)] sm:grid-cols-3">
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/75 p-4 shadow-[var(--shadow-sm)]">
          <p className="font-semibold text-[var(--fg-secondary)]">Direct Peer-to-Peer</p>
          <p className="mt-1 leading-relaxed">
            Content moves over encrypted <span translate="no">WebRTC</span> data channels with
            automatic relay fallback.
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/75 p-4 shadow-[var(--shadow-sm)]">
          <p className="font-semibold text-[var(--fg-secondary)]">Zero Accounts & Storage</p>
          <p className="mt-1 leading-relaxed">
            History stays in your browser&apos;s local storage. The signaling server retains no
            clips.
          </p>
        </div>
        <div className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/75 p-4 shadow-[var(--shadow-sm)]">
          <p className="font-semibold text-[var(--fg-secondary)]">Browser Clipboard Limits</p>
          <p className="mt-1 leading-relaxed">
            Auto-sync runs while this tab is focused. Paste anytime with Ctrl&nbsp;+&nbsp;V or
            ⌘&nbsp;+&nbsp;V.
          </p>
        </div>
      </div>
    </section>
  );
}
