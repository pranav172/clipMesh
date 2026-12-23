"use client";

import { History, Moon, QrCode, RefreshCw, Sun } from "lucide-react";
import type { ServerConnectionState } from "@/types/clipmesh";

interface AppHeaderProps {
  serverState: ServerConnectionState;
  latencyMs: number | null;
  pairedCount: number;
  deviceCount: number;
  discoveryEnabled: boolean;
  historyCount: number;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onOpenPairModal: () => void;
  onOpenHistory: () => void;
  onReconnect: () => void;
}

export function AppHeader({
  serverState,
  latencyMs,
  pairedCount,
  deviceCount,
  discoveryEnabled,
  historyCount,
  theme,
  onToggleTheme,
  onOpenPairModal,
  onOpenHistory,
  onReconnect,
}: AppHeaderProps) {
  const pad2 = (n: number) => String(n).padStart(2, "0");

  let statusDot = "bg-[var(--fg-muted)]";
  let statusText = "STANDBY";

  if (serverState === "offline") {
    statusDot = "bg-[var(--danger)]";
    statusText = "OFFLINE";
  } else if (serverState === "connecting" || serverState === "reconnecting") {
    statusDot = "bg-[var(--accent)]";
    statusText = serverState === "reconnecting" ? "RECONNECTING…" : "CONNECTING…";
  } else if (pairedCount > 0) {
    statusDot = "bg-[var(--online)]";
    statusText = `CONNECTED / ${pad2(pairedCount)} ${pairedCount === 1 ? "PEER" : "PEERS"} / ONLINE`;
  } else if (!discoveryEnabled) {
    statusDot = "bg-[var(--fg-muted)]";
    statusText = "DISCOVERY PAUSED";
  } else if (deviceCount > 0) {
    statusDot = "bg-[var(--online)]";
    statusText = `FOUND / ${pad2(deviceCount)} ${deviceCount === 1 ? "DEVICE" : "DEVICES"}`;
  } else {
    statusDot = "bg-[var(--accent)]";
    statusText = latencyMs ? `SEARCHING / ${latencyMs}MS` : "SEARCHING";
  }

  return (
    <header
      className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="safe-area-x flex h-13 items-center justify-between gap-3 sm:px-5">
        {/* Wordmark + mono status readout */}
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex shrink-0 items-center gap-2">
            <span
              className="inline-block h-2.5 w-2.5 rounded-[2px] bg-[var(--accent)]"
              aria-hidden="true"
            />
            <span
              translate="no"
              className="text-[14px] font-semibold tracking-[-0.02em] text-[var(--fg)]"
            >
              ClipMesh
            </span>
          </div>

          <span
            className="hidden h-4 w-px bg-[var(--border)] sm:inline-block"
            aria-hidden="true"
          />

          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`h-1.5 w-1.5 shrink-0 rounded-[1px] ${statusDot}`}
              aria-hidden="true"
            />
            {serverState === "offline" ? (
              <button
                type="button"
                onClick={onReconnect}
                className="tech-label inline-flex items-center gap-1.5 text-[var(--danger)] hover:underline"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                OFFLINE — RETRY
              </button>
            ) : (
              <span
                aria-live="polite"
                translate="no"
                className="tech-label truncate text-[var(--fg-secondary)]"
              >
                {statusText}
              </span>
            )}
          </div>
        </div>

        {/* Minimal utility actions */}
        <nav aria-label="Workspace Controls" className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={onOpenPairModal}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-mono font-medium uppercase tracking-[0.06em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[32px]"
            aria-label="Pair Using QR Code or PIN"
          >
            <QrCode className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden sm:inline">Pair</span>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-[11px] font-mono font-medium uppercase tracking-[0.06em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[32px]"
            aria-label={`Open Clipboard History (${historyCount} items)`}
          >
            <History className="h-3.5 w-3.5 text-[var(--fg-secondary)]" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden sm:inline">Log</span>
            <span className="tabular-nums text-[var(--fg-muted)]">
              {String(historyCount).padStart(2, "0")}
            </span>
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-[36px] w-[36px] items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)] sm:h-[32px] sm:w-[32px]"
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? (
              <Sun className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <Moon className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
