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
      className="fixed inset-0 z-50 flex justify-end overscroll-contain bg-[#252621]/50"
      role="dialog"
      aria-modal="true"
      aria-labelledby="history-drawer-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <aside className="animate-drawer-in flex h-full w-full max-w-md flex-col overscroll-contain border-l border-[var(--border-strong)] bg-[var(--surface)]">
        <div
          className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3.5"
          style={{ paddingTop: "max(0.875rem, env(safe-area-inset-top))" }}
        >
          <div>
            <h2 id="history-drawer-title" className="text-[14px] font-semibold text-[var(--fg)]">
              Clipboard history
            </h2>
            <p className="tech-label mt-0.5 text-[var(--fg-muted)]">
              Local Only / {String(items.length).padStart(2, "0")} Items
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[var(--border)] text-[var(--fg-muted)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)]"
            aria-label="Close History Drawer"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        <div className="space-y-2.5 border-b border-[var(--border)] bg-[var(--bg)] px-4 py-3">
          <div className="relative">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--fg-muted)]"
              strokeWidth={1.5}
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
              placeholder="Search text, links, filenames…"
              className="h-9 w-full rounded-[4px] border border-[var(--border)] bg-[var(--surface)] pl-8 pr-3 text-base text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:border-[var(--accent)] focus:outline-none sm:text-[13px]"
            />
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Filter by Clip Type">
            {FILTERS.map((chip) => (
              <button
                key={chip.value}
                type="button"
                aria-pressed={filter === chip.value}
                onClick={() => setFilter(chip.value)}
                className={`min-h-[28px] rounded-[3px] border px-2.5 font-mono text-[11px] uppercase tracking-[0.05em] transition-colors ${
                  filter === chip.value
                    ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-secondary)] hover:border-[var(--fg)]"
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto overscroll-contain">
          {filtered.length === 0 ? (
            <div className="flex h-48 flex-col items-center justify-center gap-2 px-4 text-center">
              <p className="text-[13px] text-[var(--fg-muted)]">
                {items.length === 0 ? "No clips saved locally." : "No matching clips."}
              </p>
              {(query || filter !== "all") && (
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setFilter("all");
                  }}
                  className="inline-flex min-h-[30px] items-center rounded-[4px] border border-[var(--border)] px-3 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--fg)] hover:border-[var(--fg)]"
                >
                  Reset
                </button>
              )}
            </div>
          ) : (
            <ul className="divide-y divide-[var(--border)]">
              {filtered.map((item) => (
                <li key={item.id} className="clip-list-item px-4 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="tech-label truncate text-[var(--fg-muted)]">
                      {item.direction === "sent" ? "SENT" : item.fromDeviceName} /{" "}
                      {formatRelativeTime(item.createdAt)}
                    </span>
                    <div className="flex items-center gap-1">
                      {item.text && (
                        <button
                          type="button"
                          onClick={() => copyItem(item)}
                          className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--fg-secondary)] hover:bg-[var(--surface-muted)]"
                          aria-label={copiedId === item.id ? "Copied" : "Copy Clip"}
                        >
                          {copiedId === item.id ? (
                            <Check className="h-3.5 w-3.5 text-[var(--online)]" strokeWidth={1.5} aria-hidden="true" />
                          ) : (
                            <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                          )}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onDelete(item.id)}
                        className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--fg-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                        aria-label="Delete History Item"
                      >
                        <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  {item.text ? (
                    <p className="mt-1.5 line-clamp-3 break-words text-[13px] leading-relaxed text-[var(--fg)]">
                      {item.text}
                    </p>
                  ) : (
                    <p className="tabular-nums mt-1.5 truncate text-[13px] font-medium text-[var(--fg)]">
                      {item.fileName} ({formatBytes(item.fileSize)})
                    </p>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>

        {items.length > 0 && (
          <div
            className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3"
            style={{ paddingBottom: "max(0.75rem, env(safe-area-inset-bottom))" }}
          >
            {confirmClear ? (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setConfirmClear(false)}
                  className="inline-flex min-h-[36px] flex-1 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fg-secondary)] hover:border-[var(--fg)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onClearAll();
                    setConfirmClear(false);
                  }}
                  className="inline-flex min-h-[36px] flex-1 items-center justify-center gap-1.5 rounded-[4px] bg-[var(--danger)] font-mono text-[11px] uppercase tracking-[0.06em] text-[#FAF9F5]"
                >
                  Clear ({items.length})
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClear(true)}
                className="inline-flex min-h-[36px] w-full items-center justify-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--danger)] transition-colors hover:border-[var(--danger)]"
              >
                <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                Clear History
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
