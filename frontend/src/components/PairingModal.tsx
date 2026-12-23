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
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-slate-950/50 p-4 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pairing-dialog-title"
    >
      <div className="animate-modal-in w-full max-w-sm overscroll-contain rounded-3xl border border-[var(--border-strong)] bg-[var(--surface)] p-6 shadow-[var(--shadow-lg)]">
        <div className="flex flex-col items-center text-center">
          <DeviceAvatar
            type={request.device.device_type}
            color={request.device.avatar_color}
            size="lg"
            onlineDot="online"
          />
          <h2
            id="pairing-dialog-title"
            className="mt-4 text-lg font-semibold tracking-tight text-[var(--fg)]"
          >
            {isIncoming
              ? `Connect with ${request.device.name}?`
              : `Waiting for ${request.device.name}…`}
          </h2>
          <p className="mt-1 text-sm text-[var(--fg-muted)]">
            <span translate="no">
              {request.device.os} · {request.device.browser}
            </span>
            {request.via === "qr" ? " · Via QR" : request.via === "pin" ? " · Via Code" : ""}
          </p>

          {/* 4-digit verification code */}
          <div className="mt-5 w-full rounded-2xl border border-[var(--border)] bg-[var(--surface-muted)] px-4 py-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
              Confirm Both Screens Match
            </p>
            <p
              translate="no"
              className="tabular-nums mt-1 font-mono text-3xl font-bold tracking-[0.28em] text-[var(--fg)]"
            >
              {request.verificationCode}
            </p>
          </div>

          {isIncoming ? (
            <>
              <label className="mt-4 flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-xl px-2 text-xs text-[var(--fg-secondary)] hover:bg-[var(--surface-muted)]">
                <input
                  type="checkbox"
                  checked={trustDevice}
                  onChange={(e) => setTrustDevice(e.target.checked)}
                  className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
                />
                <ShieldCheck className="h-3.5 w-3.5 text-[var(--success)]" aria-hidden="true" />
                <span>Trust this device to reconnect faster</span>
              </label>

              <div className="mt-4 grid w-full grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => onReject(request.requestId)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] text-sm font-medium text-[var(--fg-secondary)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                >
                  Decline
                </button>
                <button
                  ref={acceptBtnRef}
                  type="button"
                  onClick={() => onAccept(request.requestId, trustDevice)}
                  className="inline-flex min-h-[44px] items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--accent-hover)]"
                >
                  Accept
                </button>
              </div>
            </>
          ) : (
            <div className="mt-5 flex w-full flex-col items-center gap-3">
              <div className="flex items-center gap-2 text-xs font-medium text-[var(--accent)]">
                <span className="h-2 w-2 animate-pulse rounded-full bg-[var(--accent)]" aria-hidden="true" />
                Tap “Accept” on the other device…
              </div>
              <button
                type="button"
                onClick={() => onReject(request.requestId)}
                className="inline-flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[var(--border-strong)] text-sm font-medium text-[var(--fg-secondary)] transition-colors hover:bg-[var(--surface-muted)]"
              >
                Cancel Request
              </button>
            </div>
          )}
        </div>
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
      setPinError("Enter all 6 digits from your other device (or paste its pairing link).");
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
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-slate-950/50 p-4 backdrop-blur-[2px] sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-sm overscroll-contain rounded-3xl border border-[var(--border-strong)] bg-[var(--surface)] p-5 shadow-[var(--shadow-lg)]">
        <div className="flex items-center justify-between">
          <h2 id="pair-modal-title" className="text-base font-semibold text-[var(--fg)]">
            Pair a Device
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)] sm:h-9 sm:w-9"
            aria-label="Close Pairing Dialog"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Segmented tabs */}
        <div
          role="tablist"
          aria-label="Pairing Method"
          className="mt-4 grid grid-cols-2 rounded-xl bg-[var(--surface-muted)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "show"}
            onClick={() => {
              setTab("show");
              setPinError(null);
            }}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-[background-color,color,box-shadow] ${
              tab === "show"
                ? "bg-[var(--surface)] text-[var(--fg)] shadow-[var(--shadow-sm)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Show My Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "enter"}
            onClick={() => setTab("enter")}
            className={`min-h-[38px] rounded-lg text-xs font-semibold transition-[background-color,color,box-shadow] ${
              tab === "enter"
                ? "bg-[var(--surface)] text-[var(--fg)] shadow-[var(--shadow-sm)]"
                : "text-[var(--fg-muted)] hover:text-[var(--fg)]"
            }`}
          >
            Enter Code
          </button>
        </div>

        {tab === "show" ? (
          <div className="mt-5 flex flex-col items-center text-center">
            <div className="rounded-2xl border border-[var(--border)] bg-white p-4 shadow-[var(--shadow-sm)]">
              {pairUrl ? (
                <QRCodeSVG
                  value={pairUrl}
                  size={172}
                  level="M"
                  fgColor="#0F172A"
                  bgColor="#FFFFFF"
                  role="img"
                  aria-label={`QR code for pairing PIN ${pairPin}`}
                />
              ) : (
                <div className="flex h-[172px] w-[172px] items-center justify-center text-xs text-slate-500">
                  Connecting…
                </div>
              )}
            </div>
            <p className="mt-4 text-xs text-[var(--fg-muted)]">
              Scan with your phone camera, or enter this 6-digit code
            </p>
            <div className="mt-2 flex items-center gap-2">
              <span
                translate="no"
                className="tabular-nums font-mono text-2xl font-bold tracking-[0.2em] text-[var(--fg)]"
              >
                {pairPin ? `${pairPin.slice(0, 3)} ${pairPin.slice(3)}` : "••• •••"}
              </span>
              <button
                type="button"
                onClick={onRegeneratePin}
                className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]"
                aria-label="Generate New Pairing Code"
                title="Generate New Code"
              >
                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              onClick={handleCopyLink}
              disabled={!pairUrl}
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--surface-muted)] text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-hover)] disabled:opacity-50"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-[var(--success)]" aria-hidden="true" />
                  Pairing Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  Copy Pairing Link
                </>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-5" noValidate>
            <label htmlFor="pin-entry" className="block text-xs font-medium text-[var(--fg-secondary)]">
              6-Digit Code or Pairing Link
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
                // Never block typing or paste; allow links, spaces, or digits
                setPinInput(e.target.value);
                if (pinError) setPinError(null);
              }}
              className={`mt-2 h-14 w-full rounded-2xl border bg-[var(--surface-muted)] px-4 text-center font-mono text-2xl font-bold tracking-[0.2em] text-[var(--fg)] tabular-nums placeholder:font-sans placeholder:text-base placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--fg-muted)] focus:bg-[var(--surface)] focus:outline-none ${
                pinError
                  ? "border-[var(--danger)]"
                  : "border-[var(--border-strong)] focus:border-[var(--accent)]"
              }`}
            />
            {pinError ? (
              <p id="pin-entry-error" role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">
                {pinError}
              </p>
            ) : (
              <p id="pin-entry-hint" className="mt-2 text-center text-[11px] text-[var(--fg-muted)]">
                Works across different Wi-Fi & cellular networks.
              </p>
            )}
            <button
              type="submit"
              className="mt-4 inline-flex min-h-[44px] w-full items-center justify-center rounded-xl bg-[var(--accent)] text-sm font-semibold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Send Pairing Request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
