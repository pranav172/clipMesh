"use client";

import { X } from "lucide-react";
import type { ToastItem } from "@/types/clipmesh";

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: string) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  if (toasts.length === 0) return null;

  return (
    <div
      className="pointer-events-none fixed bottom-4 right-4 z-[60] flex w-[calc(100%-2rem)] max-w-xs flex-col gap-2"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      aria-live="polite"
      aria-atomic="false"
      role="status"
    >
      {toasts.map((toast) => {
        const indicator =
          toast.tone === "success"
            ? "bg-[var(--online)]"
            : toast.tone === "danger"
            ? "bg-[var(--danger)]"
            : toast.tone === "warning"
            ? "bg-[var(--warning)]"
            : "bg-[var(--accent)]";

        return (
          <div
            key={toast.id}
            className="animate-clip-in pointer-events-auto flex items-start gap-2.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2.5"
          >
            <span className={`mt-1.5 h-2 w-2 shrink-0 rounded-[1px] ${indicator}`} aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-[12px] font-medium text-[var(--fg)]">{toast.title}</p>
              {toast.description && (
                <p className="mt-0.5 text-[11px] leading-snug text-[var(--fg-muted)]">
                  {toast.description}
                </p>
              )}
              {toast.actionLabel && toast.onAction && (
                <button
                  type="button"
                  onClick={() => {
                    toast.onAction?.();
                    onDismiss(toast.id);
                  }}
                  className="tech-label mt-1.5 text-[var(--accent)] hover:underline"
                >
                  {toast.actionLabel}
                </button>
              )}
            </div>
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-[3px] text-[var(--fg-muted)] hover:text-[var(--fg)]"
              aria-label="Dismiss Notification"
            >
              <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
