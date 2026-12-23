"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, Search, Trash2, X } from "lucide-react";
import type { ClipItem, ClipKind } from "@/types/clipmesh";
import { formatBytes, formatRelativeTime } from "@/lib/protocol";
import { writeClipboardTextSafely } from "@/lib/clipboard";

interface HistoryPanelProps {
  open: boolean;
  items: ClipItem[];
  onClose: () => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

const FILTERS: { value: "all" | ClipKind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "text", label: "Text" },
  { value: "link", label: "Links" },
  { value: "image", label: "Images" },
  { value: "file", label: "Files" },
];

export function HistoryPanel({
  open,
  items,
  onClose,
  onDelete,
  onClearAll,
}: HistoryPanelProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<"all" | ClipKind>("all");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const returnFocusRef = useRef<HTMLElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      setConfirmClear(false);
      return;
    }
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      searchRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnFocusRef.current?.focus?.();
    };
  }, [open, onClose]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter !== "all" && item.kind !== filter) return false;
      if (!q) return true;
      return (
        item.text?.toLowerCase().includes(q) ||
        item.fileName?.toLowerCase().includes(q) ||
        item.fromDeviceName.toLowerCase().includes(q)
      );
    });
  }, [items, query, filter]);

  if (!open) return null;

  const copyItem = async (item: ClipItem) => {
    if (!item.text) return;
    const ok = await writeClipboardTextSafely(item.text);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1600);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end overscroll-contain bg-slate-950/45 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="animate-drawer-in flex h-full w-full max-w-md flex-col overscroll-contain border-l border-[var(--border-strong)] bg-[var(--surface)] shadow-[var(--shadow-lg)]">
        <div
          className="flex items-center justify-between border-b border-[var(--border)] px-5 py-4"
          style={{ paddingTop: "max(1rem, env(safe-area-inset-top))" }}
        >
          <div>
            <h2 id="history-drawer-title" className="text-base font-semibold text-[var(--fg)]">
              Clipboard History
            </h2>
            <p className="text-xs text-[var(--fg-muted)]">Stored locally on this device only</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:h-9 sm:w-9"
            aria-label="Close History Drawer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Search & Filter Chips */}
        <div className="space-y-3 border-b border-[var(--border)] px-5 py-3.5">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]"
              aria-hidden="true"
            />
            <label htmlFor="history-search" className="sr-only">
              Search Clipboard History
            </label>
            <input
              ref={searchRef}
              id="history-search"
              name="historySearch"
              type="search"
              autoComplete="off"
              spellCheck={false}
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search text, links, or filenames…"
              className="h-10 w-full rounded-xl border border-[var(--border)] bg-[var(--surface-muted)] pl-9 pr-3 text-base text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:bg-[var(--surface)] focus:outline-none sm:text-sm"
            />
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter by Clip Type">
            {FILTERS.map((chip) => (
              <button
                key={chip.value}
                type="button"
                aria-pressed={filter === chip.value}
                onClick={() => setFilter(chip.value)}
                className={`min-h-[32px] rounded-full px-3 text-xs font-semibold transition-colors ${
                  filter === chip.value
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--surface-muted)] text-[var(--fg-secondary)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain p-4">
          {filtered.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 text-center text-sm text-[var(--fg-muted)]">
              <p>{items.length === 0 ? "No clips saved yet." : "No matching clips found."}</p>
              {(query || filter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                  className="inline-flex min-h-[36px] items-center rounded-xl bg-[var(--surface-muted)] px-3 text-xs font-semibold text-[var(--fg)] hover:bg-[var(--surface-hover)]"
                >
                  Reset Filters
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-2">
              {filtered.map((item) => (
                <div
                  key={item.id}
                  className="clip-list-item rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]/60 p-3 transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--fg-muted)]">
                    <span className="tabular-nums truncate font-medium text-[var(--fg-secondary)]">
                      {item.direction === "sent" ? "Sent" : item.fromDeviceName} ·{" "}
                      {formatRelativeTime(item.createdAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      {item.text && (
                        <button
                          type="button"
                          onClick={() => copyItem(item)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-secondary)] transition-colors hover:bg-[var(--surface)]"
                          aria-label={copiedId === item.id ? "Copied" : "Copy Clip"}
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[var(--fg-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        aria-label="Delete History Item"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {item.text ? (
                    <p className="mt-1.5 line-clamp-3 break-words text-xs leading-relaxed text-[var(--fg)]">
                      {item.text}
                    </p>
                  ) : (
                    <p className="tabular-nums mt-1.5 truncate text-xs font-medium text-[var(--fg)]">
                      {item.fileName} ({formatBytes(item.fileSize)})
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Destructive action requires explicit confirmation */}
        {items.length > 0 && (
          <div
            className="border-t border-[var(--border)] px-5 py-3"
            style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
          >
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center rounded-xl border border-[var(--border-strong)] text-xs font-semibold text-[var(--fg-secondary)] hover:bg-[var(--surface-muted)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="inline-flex min-h-[40px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-[var(--danger)] text-xs font-semibold text-white hover:opacity-90"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Confirm Clear ({items.length})
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] text-xs font-semibold text-[var(--danger)] transition-colors hover:bg-[var(--danger-soft)]"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                Clear All History
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
