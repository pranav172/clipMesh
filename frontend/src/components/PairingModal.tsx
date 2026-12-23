"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { Check, Copy, RefreshCw, ShieldCheck, X } from "lucide-react";
import type { PairingRequestState, ServerConnectionState } from "@/types/clipmesh";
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
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#252621]/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pairing-dialog-title"
    >
      <div className="animate-modal-in w-full max-w-sm rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] p-6">
        <p className="tech-label text-[var(--fg-secondary)]">
          {isIncoming ? "Incoming Request" : "Pairing Request"}
          {request.via === "qr" ? " · QR" : request.via === "pin" ? " · Code" : ""}
        </p>

        <div className="mt-4 flex items-center gap-3.5">
          <DeviceAvatar type={request.device.device_type} size="md" status="online" />
          <div className="min-w-0">
            <h2
              id="pairing-dialog-title"
              className="truncate text-[18px] font-semibold tracking-[-0.015em] text-[var(--fg)]"
            >
              {request.device.name}
            </h2>
            <p translate="no" className="text-[14px] text-[var(--fg-secondary)]">
              {request.device.os} · {request.device.browser}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-4 py-4 text-center">
          <p className="tech-label text-[var(--fg-secondary)]">Verification Code</p>
          <p
            translate="no"
            className="tabular-nums mt-1 font-mono text-[32px] font-semibold tracking-[0.24em] text-[var(--fg)]"
          >
            {request.verificationCode}
          </p>
          <p className="mt-1 text-[14px] text-[var(--fg-secondary)]">
            Confirm this matches both screens.
          </p>
        </div>

        {isIncoming ? (
          <>
            <label className="mt-4 flex min-h-[40px] cursor-pointer items-center gap-2.5 text-[14px] text-[var(--fg)]">
              <input
                type="checkbox"
                checked={trustDevice}
                onChange={(e) => setTrustDevice(e.target.checked)}
                className="h-4 w-4 rounded-[3px] border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <ShieldCheck className="h-4 w-4 text-[var(--online)]" strokeWidth={1.75} aria-hidden="true" />
              <span>Remember as trusted device</span>
            </label>

            <div className="mt-5 grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => onReject(request.requestId)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[15px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
              >
                Decline
              </button>
              <button
                ref={acceptBtnRef}
                type="button"
                onClick={() => onAccept(request.requestId, trustDevice)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-[6px] bg-[var(--accent)] text-[15px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
              >
                Accept
              </button>
            </div>
          </>
        ) : (
          <div className="mt-5 space-y-3">
            <p className="text-center text-[14px] font-medium text-[var(--accent)]">
              Waiting for approval on the other device…
            </p>
            <button
              type="button"
              onClick={() => onReject(request.requestId)}
              className="inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-[var(--border)] text-[15px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)]"
            >
              Cancel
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
  serverState: ServerConnectionState;
  onClose: () => void;
  onRegeneratePin: () => void;
  onSubmitPin: (pin: string) => void;
  onReconnect: () => void;
}

export function PairCodeModal({
  open,
  initialTab,
  pairPin,
  serverState,
  onClose,
  onRegeneratePin,
  onSubmitPin,
  onReconnect,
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
      className="fixed inset-0 z-50 flex items-end justify-center overscroll-contain bg-[#252621]/50 p-4 sm:items-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pair-modal-title"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="animate-modal-in w-full max-w-sm rounded-[8px] border border-[var(--border-strong)] bg-[var(--surface)] p-6">
        <div className="flex items-center justify-between">
          <h2 id="pair-modal-title" className="text-[18px] font-semibold text-[var(--fg)]">
            Pair a device
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-[6px] border border-[var(--border)] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)]"
            aria-label="Close Pairing Dialog"
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>

        {/* Segmented control */}
        <div
          role="tablist"
          aria-label="Pairing Method"
          className="mt-4 grid grid-cols-2 gap-1 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "show"}
            onClick={() => {
              setTab("show");
              setPinError(null);
            }}
            className={`min-h-[40px] rounded-[4px] text-[14px] font-medium transition-colors ${
              tab === "show"
                ? "bg-[var(--fg)] text-[var(--bg)]"
                : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
            }`}
          >
            Show Code
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "enter"}
            onClick={() => setTab("enter")}
            className={`min-h-[40px] rounded-[4px] text-[14px] font-medium transition-colors ${
              tab === "enter"
                ? "bg-[var(--fg)] text-[var(--bg)]"
                : "text-[var(--fg-secondary)] hover:text-[var(--fg)]"
            }`}
          >
            Enter Code
          </button>
        </div>

        {tab === "show" ? (
          <div className="mt-6 flex flex-col items-center text-center">
            <div className="rounded-[8px] border border-[var(--border)] bg-[#FBFAF6] p-4">
              {pairUrl ? (
                <QRCodeSVG
                  value={pairUrl}
                  size={176}
                  level="M"
                  fgColor="#252621"
                  bgColor="#FBFAF6"
                  role="img"
                  aria-label={`QR code for pairing PIN ${pairPin}`}
                />
              ) : (
                <div className="flex h-[176px] w-[176px] flex-col items-center justify-center gap-3 px-2 text-center">
                  <span className="tech-label text-[#686A60]">
                    {serverState === "offline" ? "Server offline" : "Waiting for server…"}
                  </span>
                  <p className="text-[13px] leading-snug text-[#686A60]">
                    The signaling server assigns your QR code once connected.
                  </p>
                  <button
                    type="button"
                    onClick={onReconnect}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[6px] border border-[#D5D5CD] bg-white px-3 text-[13px] font-medium text-[#252621] hover:border-[#252621]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Retry
                  </button>
                </div>
              )}
            </div>

            <div className="mt-4 flex items-center gap-2.5">
              <span
                translate="no"
                className="tabular-nums font-mono text-[26px] font-semibold tracking-[0.18em] text-[var(--fg)]"
              >
                {pairPin ? `${pairPin.slice(0, 3)} ${pairPin.slice(3)}` : "--- ---"}
              </span>
              <button
                type="button"
                onClick={onRegeneratePin}
                disabled={!pairPin}
                className="inline-flex h-[40px] w-[40px] items-center justify-center rounded-[6px] border border-[var(--border)] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)] disabled:opacity-40"
                aria-label="Generate New Pairing Code"
              >
                <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <p className="mt-1.5 text-[14px] text-[var(--fg-secondary)]">
              Scan with your phone or enter this code across any network.
            </p>

            <button
              type="button"
              onClick={handleCopyLink}
              disabled={!pairUrl}
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[15px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] disabled:opacity-45"
            >
              {copiedLink ? (
                <>
                  <Check className="h-4 w-4 text-[var(--online)]" strokeWidth={1.75} aria-hidden="true" />
                  Pairing Link Copied
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  Copy Pairing Link
                </>
              )}
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="mt-6" noValidate>
            <label htmlFor="pin-entry" className="block text-[14px] font-medium text-[var(--fg)]">
              6-digit code or pairing link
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
              className={`mt-2 h-14 w-full rounded-[6px] border bg-[var(--bg)] px-4 text-center font-mono text-[24px] font-semibold tabular-nums tracking-[0.2em] text-[var(--fg)] placeholder:font-sans placeholder:text-[16px] placeholder:font-normal placeholder:tracking-normal placeholder:text-[var(--fg-secondary)] focus:outline-none ${
                pinError
                  ? "border-[var(--danger)]"
                  : "border-[var(--border-strong)] focus:border-[var(--accent)]"
              }`}
            />
            {pinError ? (
              <p id="pin-entry-error" role="alert" className="mt-2 text-[14px] text-[var(--danger)]">
                {pinError}
              </p>
            ) : (
              <p id="pin-entry-hint" className="mt-2 text-center text-[14px] text-[var(--fg-secondary)]">
                Works across Wi-Fi & mobile networks.
              </p>
            )}
            <button
              type="submit"
              className="mt-5 inline-flex min-h-[44px] w-full items-center justify-center rounded-[6px] bg-[var(--accent)] text-[15px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)]"
            >
              Send Request
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
