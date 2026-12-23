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

  let statusDot = "bg-[var(--fg-secondary)]";
  let statusText = "STANDBY";

  if (serverState === "offline") {
    statusDot = "bg-[var(--danger)]";
    statusText = "OFFLINE";
  } else if (serverState === "connecting" || serverState === "reconnecting") {
    statusDot = "bg-[var(--accent)]";
    statusText = serverState === "reconnecting" ? "RECONNECTING…" : "CONNECTING…";
  } else if (pairedCount > 0) {
    statusDot = "bg-[var(--online)]";
    statusText = `ONLINE / ${pad2(pairedCount)} ${pairedCount === 1 ? "PEER" : "PEERS"}`;
  } else if (!discoveryEnabled) {
    statusDot = "bg-[var(--fg-secondary)]";
    statusText = "PAUSED";
  } else if (deviceCount > 0) {
    statusDot = "bg-[var(--online)]";
    statusText = `ONLINE / ${pad2(deviceCount)} ${deviceCount === 1 ? "PEER" : "PEERS"}`;
  } else {
    statusDot = "bg-[var(--accent)]";
    statusText = latencyMs ? `SCANNING / ${latencyMs}MS` : "SCANNING";
  }

  return (
    <header
      className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--bg)]"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="safe-area-x mx-auto flex h-16 max-w-[960px] items-center justify-between gap-4 sm:px-6">
        {/* Brand wordmark + split-orange geometric mark */}
        <div className="flex min-w-0 items-center gap-4">
          <div className="flex shrink-0 items-center gap-2.5">
            <svg viewBox="0 0 24 24" className="h-6 w-6 shrink-0" fill="none" aria-hidden="true">
              <rect width="24" height="24" rx="4" fill="#252621" />
              <path d="M4 20V4H20L4 20Z" fill="#D94F26" />
            </svg>
            <span
              translate="no"
              className="text-[20px] font-semibold tracking-[-0.03em] text-[var(--fg)]"
            >
              clipmesh<span className="text-[var(--accent)]">.</span>
            </span>
          </div>

          <div className="hidden items-center gap-2 border-l border-[var(--border)] pl-4 sm:flex">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${statusDot}`}
              aria-hidden="true"
            />
            {serverState === "offline" ? (
              <button
                type="button"
                onClick={onReconnect}
                className="tech-label inline-flex items-center gap-1.5 text-[var(--danger)] hover:underline"
              >
                <RefreshCw className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                OFFLINE — RETRY
              </button>
            ) : (
              <span
                aria-live="polite"
                translate="no"
                className="tech-label text-[var(--fg-secondary)]"
              >
                {statusText}
              </span>
            )}
          </div>
        </div>

        {/* Minimal ≥44px utility actions */}
        <nav aria-label="Workspace Controls" className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenPairModal}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            aria-label="Pair with QR Code or PIN"
          >
            <QrCode className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline">Code</span>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3.5 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            aria-label={`Open Clipboard History (${historyCount} items)`}
          >
            <History className="h-4 w-4 text-[var(--fg-secondary)]" strokeWidth={1.75} aria-hidden="true" />
            <span className="hidden sm:inline">History</span>
            {historyCount > 0 && (
              <span className="tabular-nums font-mono text-[12px] text-[var(--fg-secondary)]">
                {pad2(historyCount)}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
