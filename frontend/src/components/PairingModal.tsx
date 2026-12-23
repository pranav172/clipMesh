"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { PairingRequestState } from "@/types/clipmesh";
import { DeviceAvatar } from "./DeviceBadge";
import { writeClipboardTextSafely } from "@/lib/clipboard";

function extractPin(raw: string): string {
  const trimmed = raw.trim();
  const urlMatch = trimmed.match(/[?&]pair=(\d{6})/);
  if (urlMatch) return urlMatch[1];
  return trimmed.replace(/\D/g, "").slice(0, 6);
}

function isFinePointer(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(pointer: fine)").matches;
}

interface PairingApprovalModalProps {
  request: PairingRequestState;
  onAccept: (requestId: string, trustDevice: boolean) => void;
  onReject: (requestId: string) => void;
}

export function PairingApprovalModal({
  request,
  onAccept,
  onReject,
}: PairingApprovalModalProps) {
  const [trustDevice, setTrustDevice] = useState(true);
  const acceptBtnRef = useRef<HTMLButtonElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    if (request.direction === "incoming") {
      acceptBtnRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onReject(request.requestId);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnFocusRef.current?.focus?.();
    };
  }, [onReject, request.direction, request.requestId]);

  const isIncoming = request.direction === "incoming";

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#252621]/55 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pairing-dialog-title"
    >
      <div className="animate-modal-in w-full max-w-sm rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <span className="tech-label text-[var(--fg-muted)]">
            {isIncoming ? "Incoming Request" : "Pairing Request"}
            {request.via === "qr" ? " / QR" : request.via === "pin" ? " / Code" : ""}
          </span>
          <span className="h-2 w-2 rounded-[1px] bg-[var(--accent)]" aria-hidden="true" />
        </div>

        <div className="mt-4 flex items-center gap-3">
          <DeviceAvatar type={request.device.device_type} size="md" status="online" />
          <div className="min-w-0">
            <h2
              id="pairing-dialog-title"
              className="truncate text-[16px] font-semibold text-[var(--fg)]"
            >
              {request.device.name}
            </h2>
            <p translate="no" className="tech-label mt-0.5 text-[var(--fg-muted)]">
              {request.device.os} / {request.device.browser}
            </p>
          </div>
        </div>

        <div className="mt-4 rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-4 py-3 text-center">
          <p className="tech-label text-[var(--fg-muted)]">Verification Code</p>
          <p
            translate="no"
            className="tabular-nums mt-1 font-mono text-[28px] font-semibold tracking-[0.26em] text-[var(--fg)]"
          >
            {request.verificationCode}
          </p>
          <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
            Confirm this matches the other device.
          </p>
        </div>

        {isIncoming ? (
          <>
            <label className="mt-3 flex min-h-[36px] cursor-pointer items-center gap-2 text-[12px] text-[var(--fg-secondary)]">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="h-4 w-4 rounded-[2px] border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <ShieldCheck className="h-3.5 w-3.5 text-[var(--online)]" strokeWidth={1.5} aria-hidden="true" />
              <span>Remember as trusted device</span>
            </label>

            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => onReject(request.requestId)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)] text-[12px] font-mono uppercase tracking-[0.06em] text-[var(--fg-secondary)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
              >
                Decline
              </button>
              <button
                ref={acceptBtnRef}
                type="button"
                onClick={() => onAccept(request.requestId, trustDevice)}
                className="inline-flex min-h-[40px] items-center justify-center rounded-[4px] bg-[var(--accent)] text-[12px] font-mono font-medium uppercase tracking-[0.06em] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Accept
              </button>
            </div>
          </>
        ) : (
          <div className="mt-4 space-y-3">
            <p className="tech-label text-center text-[var(--accent)]">
              Waiting for approval on peer…
            </p>
            <button
              type="button"
              onClick={() => onReject(request.requestId)}
              className="inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] border border-[var(--border)] text-[12px] font-mono uppercase tracking-[0.06em] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)]"
            >
              Cancel Request
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

interface PairCodeModalProps {
  open: boolean;
  initialTab: "show" | "enter";
  pairPin: string | null;
  onClose: () => void;
  onRegeneratePin: () => void;
  onSubmitPin: (pin: string) => void;
}

export function PairCodeModal({
  open,
  initialTab,
  pairPin,
  onClose,
  onRegeneratePin,
  onSubmitPin,
}: PairCodeModalProps) {
  const [tab, setTab] = useState<"show" | "enter">(initialTab);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const pinInputRef = useRef<HTMLInputElement | null>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    setTab(initialTab);
    setPinError(null);
  }, [initialTab, open]);

  useEffect(() => {
    if (!open) return;
    returnFocusRef.current = document.activeElement as HTMLElement | null;
    if (tab === "enter" && isFinePointer()) {
      pinInputRef.current?.focus();
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      returnFocusRef.current?.focus?.();
    };
  }, [open, onClose, tab]);

  if (!open) return null;

  const pairUrl =
    typeof window !== "undefined" && pairPin
      ? `${window.location.origin}/?pair=${pairPin}`
      : "";

  const handleCopyLink = async () => {
    if (!pairUrl) return;
    const ok = await writeClipboardTextSafely(pairUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = extractPin(pinInput);
    if (cleaned.length !== 6) {
      setPinError("Enter all 6 digits or paste a valid pairing link.");
      pinInputRef.current?.focus();
      return;
    }
    setPinError(null);
    onSubmitPin(cleaned);
    setPinInput("");
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#252621]/55 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-sm rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-5">
        <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
          <h2
            id="pair-modal-title"
            className="text-[14px] font-semibold tracking-[-0.01em] text-[var(--fg)]"
          >
            Pair a device
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
            aria-label="Close Pairing Dialog"
          >
            <X className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
        </div>

        {/* Flat segmented tab switch */}
        <div
          role="tablist"
          aria-label="Pairing Method"
          className="mt-4 grid grid-cols-2 rounded-[4px] border border-[var(--border)] bg-[var(--bg)] p-0.5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "show"}
            onClick={() => {
              setTab("show");
              setPinError(null);
            }}
            className={`min-h-[34px] rounded-[3px] font-mono text-[11px] font-medium uppercase tracking-[0.06em] transition-colors ${
              tab === "show"
                ? "bg-[var(--fg)] text-[var(--bg)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Show Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "enter"}
            onClick={() => setTab("enter")}
            className={`min-h-[34px] rounded-[3px] font-mono text-[11px] font-medium uppercase tracking-[0.06em] transition-colors ${
              tab === "enter"
                ? "bg-[var(--fg)] text-[var(--bg)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Enter Code
          </button>
        </div>

        {tab === "show" ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <div className="rounded-[4px] border border-[var(--border)] bg-[#FAF9F5] p-3.5">
              {pairUrl ? (
                <QRCodeSVG
                  value={pairUrl}
                  size={168}
                  level="M"
                  fgColor="#252621"
                  bgColor="#FAF9F5"
                  role="img"
                  aria-label={`QR code for pairing PIN ${pairPin}`}
                />
              ) : (
                <div className="tech-label flex h-[168px] w-[168px] items-center justify-center text-[#66675F]">
                  Waiting for server…
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2">
              <span
                translate="no"
                className="tabular-nums font-mono text-[24px] font-semibold tracking-[0.2em] text-[var(--fg)]"
              >
                {pairPin ? `${pairPin.slice(0, 3)} ${pairPin.slice(3)}` : "--- ---"}
              </span>
              <button
                type="button"
                onClick={onRegeneratePin}
                className="inline-flex h-8 w-8 items-center justify-center rounded-[4px] border border-[var(--border)] text-[var(--fg-muted)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)]"
                aria-label="Generate New Pairing Code"
                title="Refresh Code"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
              </button>
            </div>
            <p className="mt-1 text-[12px] text-[var(--fg-muted)]">
              Scan with your phone or enter this code across any network.
            </p>

            <button
              type="button"
              onClick={handleCopyLink}
              disabled={!pairUrl}
              className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center gap-2 rounded-[4px] border border-[var(--border)] bg-[var(--bg)] font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] disabled:opacity-50"
            >
              {copiedLink ? (
                <>
                  <Check className="h-3.5 w-3.5 text-[var(--online)]" strokeWidth={1.5} aria-hidden="true" />
                  Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  Copy Pairing Link
                </>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5" noValidate>
            <label htmlFor="pin-entry" className="tech-label block text-[var(--fg-secondary)]">
              6-Digit Code or Link
            </label>
            <input
              ref={pinInputRef}
              id="pin-entry"
              name="pairingCode"
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              spellCheck={false}
              placeholder="012 345…"
              value={pinInput}
              aria-invalid={Boolean(pinError)}
              aria-describedby={pinError ? "pin-entry-error" : "pin-entry-hint"}
              onChange={(e) => {
                setPinInput(e.target.value);
                if (pinError) setPinError(null);
              }}
              className={`mt-2 h-13 w-full rounded-[4px] border bg-[var(--bg)] px-3 text-center font-mono text-[22px] font-semibold tabular-nums tracking-[0.2em] text-[var(--fg)] placeholder:font-sans placeholder:text-[14px] placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--fg-muted)] focus:outline-none ${
                pinError
                  ? "border-[var(--danger)]"
                  : "border-[var(--border-strong)] focus:border-[var(--accent)]"
              }`}
            />
            {pinError ? (
              <p id="pin-entry-error" role="alert" className="mt-2 text-[12px] text-[var(--danger)]">
                {pinError}
              </p>
            ) : (
              <p id="pin-entry-hint" className="mt-2 text-center text-[12px] text-[var(--fg-muted)]">
                Works across Wi-Fi & mobile networks.
              </p>
            )}
            <button
              type="submit"
              className="mt-4 inline-flex min-h-[40px] w-full items-center justify-center rounded-[4px] bg-[var(--accent)] font-mono text-[12px] font-medium uppercase tracking-[0.06em] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Send Request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
