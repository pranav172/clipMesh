"use client";

import { History, Moon, QrCode, Sun, WifiOff } from "lucide-react";
import type { ServerConnectionState } from "@/types/clipmesh";

interface AppHeaderProps {
  serverState: ServerConnectionState;
  latencyMs: number | null;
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
  historyCount,
  theme,
  onToggleTheme,
  onOpenPairModal,
  onOpenHistory,
  onReconnect,
}: AppHeaderProps) {
  const statusMeta =
    serverState === "online"
      ? {
          dot: "bg-[var(--success)]",
          label: latencyMs ? `Live · ${latencyMs}\u00A0ms` : "Live",
          clickable: false,
        }
      : serverState === "connecting" || serverState === "reconnecting"
      ? {
          dot: "bg-[var(--warning)] animate-pulse",
          label: serverState === "reconnecting" ? "Reconnecting…" : "Connecting…",
          clickable: false,
        }
      : {
          dot: "bg-[var(--danger)]",
          label: "Offline",
          clickable: true,
        };

  return (
    <header
      className="sticky top-0 z-30 border-b border-[var(--border)] bg-[var(--surface)]/90 backdrop-blur-md"
      style={{ paddingTop: "env(safe-area-inset-top)" }}
    >
      <div className="safe-area-x mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 sm:px-6">
        {/* Brand & live status */}
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--accent)] text-white shadow-[var(--shadow-sm)]">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" aria-hidden="true">
              <g>
                <rect x="3" y="4" width="10" height="12" rx="2.5" stroke="currentColor" strokeWidth="2.1" />
                <rect
                  x="11"
                  y="8"
                  width="10"
                  height="12"
                  rx="2.5"
                  fill="var(--accent)"
                  stroke="currentColor"
                  strokeWidth="2.1"
                />
                <circle cx="8" cy="10" r="1.25" fill="currentColor" />
                <circle cx="16" cy="14" r="1.25" fill="currentColor" />
              </g>
            </svg>
          </div>
          <div className="min-w-0">
            <h1
              translate="no"
              className="truncate text-base font-semibold leading-tight tracking-tight text-[var(--fg)]"
            >
              ClipMesh
            </h1>
            <div className="flex items-center gap-1.5 text-xs text-[var(--fg-muted)]">
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${statusMeta.dot}`}
                aria-hidden="true"
              />
              {statusMeta.clickable ? (
                <button
                  type="button"
                  onClick={onReconnect}
                  className="inline-flex items-center gap-1 font-medium text-[var(--danger)] transition-colors hover:underline"
                >
                  <WifiOff className="h-3 w-3" aria-hidden="true" />
                  Retry Connection
                </button>
              ) : (
                <span aria-live="polite" className="tabular-nums">
                  {statusMeta.label}
                </span>
              )}
            </div>
          </div>
        </div>

        {/* Primary header actions — ≥44px tap targets on mobile */}
        <nav aria-label="Workspace Controls" className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onOpenPairModal}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--fg)] shadow-[var(--shadow-sm)] transition-[background-color,border-color] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] sm:min-h-[40px]"
            aria-label="Pair Using QR Code or PIN"
          >
            <QrCode className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <span className="hidden sm:inline">Pair Code</span>
          </button>

          <button
            type="button"
            onClick={onOpenHistory}
            className="relative inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3 text-sm font-medium text-[var(--fg)] shadow-[var(--shadow-sm)] transition-[background-color,border-color] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] sm:min-h-[40px]"
            aria-label={`Open Clipboard History (${historyCount} items)`}
          >
            <History className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
            <span className="hidden sm:inline">History</span>
            {historyCount > 0 && (
              <span className="tabular-nums inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--surface-muted)] px-1.5 text-[11px] font-semibold text-[var(--fg-secondary)]">
                {historyCount > 99 ? "99+" : historyCount}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={onToggleTheme}
            className="inline-flex h-[44px] w-[44px] items-center justify-center rounded-xl border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-secondary)] shadow-[var(--shadow-sm)] transition-[background-color,border-color,color] hover:border-[var(--border-strong)] hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:h-10 sm:w-10"
            aria-label={theme === "dark" ? "Switch to Light Mode" : "Switch to Dark Mode"}
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
        </nav>
      </div>
    </header>
  );
}
