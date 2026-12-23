"use client";

import { useState } from "react";
import { Check, Pencil, QrCode, ShieldCheck } from "lucide-react";
import type { DiscoveredDevice, LocalDeviceProfile } from "@/types/clipmesh";
import { DeviceAvatar } from "./DeviceBadge";

interface DeviceSidebarProps {
  me: LocalDeviceProfile;
  devices: DiscoveredDevice[];
  activePeerId: string | null;
  pairPin: string | null;
  pendingTargetId: string | null;
  trustedIds: string[];
  discoveryEnabled: boolean;
  onToggleDiscovery: () => void;
  onConnectDevice: (device: DiscoveredDevice) => void;
  onRenameSelf: (name: string) => void;
  onOpenPairModal: (tab: "show" | "enter") => void;
}

export function DeviceSidebar({
  me,
  devices,
  activePeerId,
  pairPin,
  pendingTargetId,
  trustedIds,
  discoveryEnabled,
  onToggleDiscovery,
  onConnectDevice,
  onRenameSelf,
  onOpenPairModal,
}: DeviceSidebarProps) {
  const [editing, setEditing] = useState(false);
  const [draftName, setDraftName] = useState(me.name);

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

  return (
    <aside
      aria-label="Devices"
      className="hidden w-[272px] shrink-0 flex-col border-r border-[var(--border)] bg-[var(--surface)] lg:flex"
    >
      {/* This Device block */}
      <div className="border-b border-[var(--border)] p-4">
        <p className="tech-label mb-2.5 text-[var(--fg-muted)]">This Device</p>
        <div className="flex items-start gap-2.5">
          <DeviceAvatar type={me.device_type} status="self" />
          <div className="min-w-0 flex-1">
            {editing ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  commitName();
                }}
                className="flex items-center gap-1"
              >
                <label htmlFor="sidebar-device-name" className="sr-only">
                  Device Name
                </label>
                <input
                  id="sidebar-device-name"
                  type="text"
                  value={draftName}
                  onChange={(e) => setDraftName(e.target.value)}
                  onBlur={commitName}
                  maxLength={48}
                  spellCheck={false}
                  autoFocus
                  className="h-7 min-w-0 flex-1 rounded-[4px] border border-[var(--accent)] bg-[var(--bg)] px-2 text-[13px] font-medium text-[var(--fg)] focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[4px] bg-[var(--accent)] text-[var(--accent-fg)]"
                  aria-label="Save Name"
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
                className="group flex max-w-full items-center gap-1.5 text-left text-[13px] font-medium text-[var(--fg)] hover:text-[var(--accent)]"
                title="Rename This Device"
              >
                <span className="truncate">{me.name}</span>
                <Pencil
                  className="h-3 w-3 shrink-0 text-[var(--fg-muted)] opacity-0 transition-opacity group-hover:opacity-100"
                  strokeWidth={1.5}
                  aria-hidden="true"
                />
              </button>
            )}
            <p translate="no" className="tech-label mt-0.5 truncate text-[var(--fg-muted)]">
              {me.os} / {me.browser}
            </p>
          </div>
        </div>

        {/* PIN row */}
        <div className="mt-3 flex items-center justify-between rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-2.5 py-1.5">
          <span className="tech-label text-[var(--fg-muted)]">Code</span>
          <button
            type="button"
            onClick={() => onOpenPairModal("show")}
            className="inline-flex items-center gap-1.5 font-mono text-[12px] font-medium tabular-nums tracking-[0.12em] text-[var(--fg)] hover:text-[var(--accent)]"
            title="Show QR Code"
          >
            <span translate="no">{formattedPin}</span>
            <QrCode className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>
      </div>

      {/* Discovery toggle bar */}
      <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-2.5">
        <span className="tech-label text-[var(--fg-muted)]">
          Peers ({String(devices.length).padStart(2, "0")})
        </span>
        <button
          type="button"
          onClick={onToggleDiscovery}
          aria-pressed={discoveryEnabled}
          className={`tech-label rounded-[4px] border px-2 py-0.5 transition-colors ${
            discoveryEnabled
              ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
              : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg-muted)] hover:border-[var(--fg)]"
          }`}
        >
          {discoveryEnabled ? "Scan On" : "Scan Off"}
        </button>
      </div>

      {/* Device rows */}
      <div className="flex-1 overflow-y-auto">
        {devices.length === 0 ? (
          <div className="px-4 py-6">
            <p className="text-[12px] leading-relaxed text-[var(--fg-muted)]">
              {discoveryEnabled
                ? "Open ClipMesh on another device on your network or pair with a 6-digit code."
                : "Discovery is paused. Enable Scan to locate nearby devices."}
            </p>
            <button
              type="button"
              onClick={() => onOpenPairModal("enter")}
              className="mt-3 inline-flex h-8 w-full items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--bg)] text-[11px] font-mono uppercase tracking-[0.06em] text-[var(--fg)] transition-colors hover:border-[var(--fg)]"
            >
              Enter Code…
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {devices.map((device) => {
              const isSelected = activePeerId === device.id;
              const isWaiting = pendingTargetId === device.id;
              const isTrusted = trustedIds.includes(device.id) || device.network_hint === "trusted";
              return (
                <li key={device.id}>
                  <button
                    type="button"
                    onClick={() => onConnectDevice(device)}
                    disabled={isWaiting}
                    className={`flex w-full items-center gap-2.5 px-4 py-3 text-left transition-colors ${
                      isSelected
                        ? "bg-[var(--surface-muted)]"
                        : "hover:bg-[var(--bg)]"
                    }`}
                  >
                    <DeviceAvatar
                      type={device.device_type}
                      status={device.paired ? "paired" : "online"}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1">
                        <span className="truncate text-[13px] font-medium text-[var(--fg)]">
                          {device.name}
                        </span>
                        {isTrusted && (
                          <ShieldCheck
                            className="h-3 w-3 shrink-0 text-[var(--online)]"
                            strokeWidth={1.5}
                            aria-label="Trusted Device"
                          />
                        )}
                      </div>
                      <p translate="no" className="tech-label mt-0.5 truncate text-[var(--fg-muted)]">
                        {device.paired
                          ? "CONNECTED"
                          : isWaiting
                          ? "PAIRING…"
                          : `${device.os} / ${device.browser}`}
                      </p>
                    </div>
                    <span
                      className={`tech-label shrink-0 ${
                        device.paired
                          ? "text-[var(--online)]"
                          : isWaiting
                          ? "text-[var(--warning)]"
                          : "text-[var(--accent)]"
                      }`}
                    >
                      {device.paired ? "Open" : isWaiting ? "…" : "Pair"}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Footer specification line */}
      <div className="border-t border-[var(--border)] px-4 py-3">
        <p className="tech-label text-[var(--fg-muted)]">Local Storage / Zero Cloud DB</p>
      </div>
    </aside>
  );
}
