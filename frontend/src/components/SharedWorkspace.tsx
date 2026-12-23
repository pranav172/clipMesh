"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileText,
  Image as ImageIcon,
  Link2,
  Lock,
  Paperclip,
  Send,
  ShieldCheck,
  ShieldOff,
  Unplug,
  Upload,
  X,
  Zap,
} from "lucide-react";
import type {
  ClipItem,
  DiscoveredDevice,
  P2PRoute,
  PeerChannelState,
  TransferProgress,
} from "@/types/clipmesh";
import { DeviceAvatar } from "./DeviceBadge";
import { formatBytes, formatRelativeTime } from "@/lib/protocol";
import { writeClipboardTextSafely } from "@/lib/clipboard";

function isApplePlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

interface SharedWorkspaceProps {
  peer: DiscoveredDevice;
  pairedPeers: DiscoveredDevice[];
  broadcastAll: boolean;
  channelState: PeerChannelState;
  p2pRoute: P2PRoute;
  e2eeFingerprint: string | null;
  clips: ClipItem[];
  transfer: TransferProgress | null;
  isTrusted: boolean;
  autoSyncEnabled: boolean;
  onSelectPeer: (peer: DiscoveredDevice) => void;
  onToggleBroadcastAll: () => void;
  onCancelTransfer: () => void;
  onToggleAutoSync: () => void;
  onToggleTrust: () => void;
  onSendText: (text: string) => void;
  onSendFile: (file: File) => void;
  onPasteFromClipboard: () => void;
  onBackToRadar: () => void;
  onDisconnect: () => void;
}

export function SharedWorkspace({
  peer,
  pairedPeers,
  broadcastAll,
  channelState,
  p2pRoute,
  e2eeFingerprint,
  clips,
  transfer,
  isTrusted,
  autoSyncEnabled,
  onSelectPeer,
  onToggleBroadcastAll,
  onCancelTransfer,
  onToggleAutoSync,
  onToggleTrust,
  onSendText,
  onSendFile,
  onPasteFromClipboard,
  onBackToRadar,
  onDisconnect,
}: SharedWorkspaceProps) {
  const [draft, setDraft] = useState("");
  const [draftError, setDraftError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isMac, setIsMac] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    setIsMac(isApplePlatform());
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      textareaRef.current?.focus();
    }
  }, [peer.id]);

  const sendShortcut = isMac ? "⌘\u00A0+\u00A0Enter" : "Ctrl\u00A0+\u00A0Enter";
  const pasteShortcut = isMac ? "⌘\u00A0+\u00A0V" : "Ctrl\u00A0+\u00A0V";

  const submitDraft = () => {
    const value = draft;
    if (!value.trim()) {
      setDraftError("Enter text, paste a link, or attach a file to send.");
      textareaRef.current?.focus();
      return;
    }
    setDraftError(null);
    onSendText(value);
    setDraft("");
    if (typeof window !== "undefined" && window.matchMedia("(pointer: fine)").matches) {
      textareaRef.current?.focus();
    }
  };

  const handleCopyItem = async (item: ClipItem) => {
    if (!item.text) return;
    const ok = await writeClipboardTextSafely(item.text);
    if (ok) {
      setCopiedId(item.id);
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1800);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = Array.from(e.dataTransfer.files);
    files.forEach((file) => onSendFile(file));
  };

  const routeLabel =
    p2pRoute === "turn"
      ? "TURN Relay"
      : p2pRoute === "lan"
      ? "LAN Direct"
      : "Direct P2P";

  const channelMeta =
    channelState === "p2p"
      ? {
          label: routeLabel,
          className: "bg-[var(--success-soft)] text-[var(--success)]",
          icon: <Zap className="h-3 w-3" aria-hidden="true" />,
        }
      : channelState === "connecting"
      ? {
          label: "Negotiating P2P…",
          className: "bg-[var(--warning-soft)] text-[var(--warning)]",
          icon: <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-current" aria-hidden="true" />,
        }
      : {
          label: e2eeFingerprint ? "E2EE Relay" : "Encrypted Relay",
          className: "bg-[var(--accent-soft)] text-[var(--accent)]",
          icon: e2eeFingerprint ? (
            <Lock className="h-3 w-3" aria-hidden="true" />
          ) : (
            <ShieldCheck className="h-3 w-3" aria-hidden="true" />
          ),
        };

  return (
    <section
      className="safe-area-x relative mx-auto flex w-full max-w-4xl flex-col gap-4 pb-14 pt-5 sm:px-6"
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setIsDragging(false);
      }}
      onDrop={handleDrop}
    >
      {/* Clean drag-and-drop overlay (disables selection & pointer interaction inside) */}
      {isDragging && (
        <div
          className="pointer-events-none fixed inset-4 z-40 flex select-none flex-col items-center justify-center rounded-3xl border-2 border-dashed border-[var(--accent)] bg-[var(--accent-soft)]/95 backdrop-blur-sm"
          aria-hidden="true"
        >
          <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--accent)] text-white shadow-[var(--shadow-md)]">
            <Upload className="h-7 w-7" />
          </div>
          <p className="mt-3 text-base font-semibold text-[var(--fg)]">
            Drop to Send to {peer.name}
          </p>
          <p className="mt-1 text-xs text-[var(--fg-muted)]">
            Images & files transfer directly over <span translate="no">WebRTC</span>
          </p>
        </div>
      )}

      {/* Connected Peer Header Card */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToRadar}
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-xl text-[var(--fg-secondary)] transition-colors hover:bg-[var(--surface-muted)] sm:h-10 sm:w-10"
            aria-label="Back to Nearby Devices"
            title="View Nearby Devices"
          >
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
          </button>
          <DeviceAvatar
            type={peer.device_type}
            color={peer.avatar_color}
            size="md"
            onlineDot="paired"
          />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-sm font-semibold text-[var(--fg)] sm:text-base">
                {peer.name}
              </h2>
              <span
                translate="no"
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${channelMeta.className}`}
              >
                {channelMeta.icon}
                {channelMeta.label}
              </span>
            </div>
            <p className="mt-0.5 text-xs text-[var(--fg-muted)]">
              <span translate="no">
                {peer.os} · {peer.browser}
              </span>{" "}
              · Connected
              {e2eeFingerprint && (
                <span
                  translate="no"
                  className="tabular-nums ml-2 inline-flex items-center gap-1 font-mono text-[11px] text-[var(--success)]"
                  title="End-to-end encryption safety code (ECDH P-256 + AES-256-GCM)"
                >
                  <Lock className="h-3 w-3" aria-hidden="true" />
                  {e2eeFingerprint}
                </span>
              )}
            </p>
          </div>
        </div>

        {/* Separated Trust & Disconnect controls */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTrust}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
              isTrusted
                ? "border-[var(--success)]/35 bg-[var(--success-soft)] text-[var(--success)]"
                : "border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg-secondary)] hover:bg-[var(--surface-muted)]"
            }`}
            aria-pressed={isTrusted}
          >
            {isTrusted ? (
              <ShieldCheck className="h-3.5 w-3.5" aria-hidden="true" />
            ) : (
              <ShieldOff className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isTrusted ? "Trusted" : "Trust"}</span>
          </button>

          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg-secondary)] transition-colors hover:border-[var(--danger)]/45 hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
          >
            <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {/* Multi-Device Room Bar (shown when 2+ devices are paired) */}
      {pairedPeers.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/80 px-3.5 py-2.5 shadow-[var(--shadow-sm)]"
          role="group"
          aria-label="Paired Devices"
        >
          <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Room ({pairedPeers.length}):
          </span>
          {pairedPeers.map((p) => {
            const active = !broadcastAll && p.id === peer.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPeer(p)}
                className={`inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "bg-[var(--accent)] text-white"
                    : "bg-[var(--surface-muted)] text-[var(--fg-secondary)] hover:bg-[var(--surface-hover)]"
                }`}
              >
                <span className="h-1.5 w-1.5 rounded-full bg-current opacity-80" aria-hidden="true" />
                {p.name}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={broadcastAll}
            onClick={onToggleBroadcastAll}
            className={`ml-auto inline-flex min-h-[32px] items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors ${
              broadcastAll
                ? "bg-[var(--success)] text-white"
                : "border border-[var(--border-strong)] bg-[var(--surface)] text-[var(--fg)] hover:bg-[var(--surface-muted)]"
            }`}
          >
            Send to All ({pairedPeers.length})
          </button>
        </div>
      )}

      {/* Instant Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitDraft();
        }}
        className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)]"
        noValidate
      >
        <label htmlFor="clip-composer" className="sr-only">
          Message or link to send to {peer.name}
        </label>
        <textarea
          ref={textareaRef}
          id="clip-composer"
          name="clipText"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            if (draftError) setDraftError(null);
          }}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
              e.preventDefault();
              submitDraft();
            }
          }}
          rows={3}
          aria-invalid={Boolean(draftError)}
          aria-describedby={draftError ? "clip-composer-error" : undefined}
          placeholder={`Type or paste text, links, or drop a file… (${sendShortcut} to send)`}
          className={`w-full resize-none rounded-xl border bg-[var(--surface-muted)] px-3.5 py-3 text-base leading-relaxed text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:bg-[var(--surface)] focus:outline-none sm:text-sm ${
            draftError
              ? "border-[var(--danger)]"
              : "border-[var(--border)] focus:border-[var(--accent)]"
          }`}
        />

        {draftError && (
          <p id="clip-composer-error" role="alert" className="mt-2 text-xs font-medium text-[var(--danger)]">
            {draftError}
          </p>
        )}

        {/* Active Transfer Progress (with cancel control) */}
        {transfer && (
          <div className="mt-3 rounded-xl bg-[var(--accent-soft)] p-3" aria-live="polite">
            <div className="flex items-center justify-between gap-2 text-xs font-semibold text-[var(--fg)]">
              <span className="truncate">
                {transfer.direction === "sending" ? "Sending" : "Receiving"} {transfer.fileName}…
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="tabular-nums font-mono text-[var(--accent)]">
                  {Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}%
                </span>
                {transfer.direction === "sending" && (
                  <button
                    type="button"
                    onClick={onCancelTransfer}
                    className="inline-flex h-6 w-6 items-center justify-center rounded-md text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface)] hover:text-[var(--danger)]"
                    aria-label="Cancel File Transfer"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div
              role="progressbar"
              aria-valuenow={Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-[var(--surface)]"
            >
              <div
                className="h-full origin-left rounded-full bg-[var(--accent)] transition-transform duration-150"
                style={{
                  transform: `scaleX(${Math.min(
                    1,
                    transfer.loaded / Math.max(1, transfer.fileSize)
                  )})`,
                }}
              />
            </div>
          </div>
        )}

        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPasteFromClipboard}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] sm:min-h-[40px]"
            >
              <ClipboardPaste className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
              Send Clipboard
            </button>

            <input
              ref={fileInputRef}
              id="clip-file-input"
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                const files = Array.from(e.target.files || []);
                files.forEach((f) => onSendFile(f));
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--fg)] transition-colors hover:bg-[var(--surface-muted)] sm:min-h-[40px]"
            >
              <Paperclip className="h-4 w-4 text-[var(--fg-secondary)]" aria-hidden="true" />
              File or Image
            </button>

            <label className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl px-2 text-xs text-[var(--fg-muted)] transition-colors hover:bg-[var(--surface-muted)] hover:text-[var(--fg)]">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={onToggleAutoSync}
                className="h-4 w-4 rounded border-[var(--border-strong)] accent-[var(--accent)]"
              />
              <span>Auto-sync on focus</span>
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--accent)] px-4 text-xs font-semibold text-white shadow-[var(--shadow-sm)] transition-colors hover:bg-[var(--accent-hover)] sm:min-h-[40px]"
          >
            <Send className="h-3.5 w-3.5" aria-hidden="true" />
            Send Clip
          </button>
        </div>
      </form>

      {/* Live Shared Clipboard Stream */}
      <div className="mt-1">
        <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-1">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fg-muted)]">
            Shared Clipboard Stream
          </h3>
          <span className="text-[11px] text-[var(--fg-muted)]">
            Press {pasteShortcut} anywhere to send instantly
          </span>
        </div>

        {clips.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-strong)] bg-[var(--surface)]/75 p-10 text-center shadow-[var(--shadow-sm)]">
            <p className="text-sm font-semibold text-[var(--fg-secondary)]">
              You’re connected — send your first clip
            </p>
            <p className="mt-1 text-xs leading-relaxed text-[var(--fg-muted)]">
              Type above, tap “Send Clipboard”, press {pasteShortcut}, or drop any image or file
              (up to 1.2&nbsp;MB over relay, unlimited over direct <span translate="no">P2P</span>).
            </p>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            {clips.map((item) => {
              const isSent = item.direction === "sent";
              const isCopied = copiedId === item.id;
              const downloadUrl = item.objectUrl || item.dataUrl;

              return (
                <article
                  key={item.id}
                  className="clip-list-item animate-clip-in rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4 shadow-[var(--shadow-sm)] transition-colors hover:border-[var(--border-strong)]"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2 text-xs text-[var(--fg-muted)]">
                      <span
                        className={`inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-lg ${
                          item.kind === "link"
                            ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                            : item.kind === "image"
                            ? "bg-purple-500/10 text-purple-700 dark:text-purple-400"
                            : item.kind === "file"
                            ? "bg-amber-500/10 text-amber-700 dark:text-amber-400"
                            : "bg-[var(--surface-muted)] text-[var(--fg-secondary)]"
                        }`}
                        aria-hidden="true"
                      >
                        {item.kind === "link" ? (
                          <Link2 className="h-3.5 w-3.5" />
                        ) : item.kind === "image" ? (
                          <ImageIcon className="h-3.5 w-3.5" />
                        ) : item.kind === "file" ? (
                          <FileText className="h-3.5 w-3.5" />
                        ) : (
                          <Copy className="h-3.5 w-3.5" />
                        )}
                      </span>
                      <span className="truncate font-medium text-[var(--fg-secondary)]">
                        {isSent ? `Sent to ${peer.name}` : `From ${item.fromDeviceName}`}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums shrink-0">
                        {formatRelativeTime(item.createdAt)}
                      </span>
                      <span
                        translate="no"
                        className="hidden rounded-full bg-[var(--surface-muted)] px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide sm:inline"
                      >
                        {item.transport === "p2p" ? "P2P" : "Relay"}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.text && (
                        <button
                          type="button"
                          onClick={() => handleCopyItem(item)}
                          className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold transition-colors ${
                            isCopied
                              ? "bg-[var(--success-soft)] text-[var(--success)]"
                              : "bg-[var(--surface-muted)] text-[var(--fg)] hover:bg-[var(--surface-hover)]"
                          }`}
                          aria-label={isCopied ? "Copied to Clipboard" : "Copy Clip Text"}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                              Copy
                            </>
                          )}
                        </button>
                      )}
                      {item.kind === "link" && item.text && (
                        <a
                          href={item.text.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[var(--accent-soft)] text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                          aria-label="Open Link in New Tab"
                        >
                          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                      )}
                      {downloadUrl && (item.kind === "file" || item.kind === "image") && (
                        <a
                          href={downloadUrl}
                          download={item.fileName || "clipmesh-file"}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-[var(--accent-soft)] px-2.5 text-xs font-semibold text-[var(--accent)] transition-colors hover:bg-[var(--accent)] hover:text-white"
                        >
                          <Download className="h-3.5 w-3.5" aria-hidden="true" />
                          Save File
                        </a>
                      )}
                    </div>
                  </div>

                  {item.text && (
                    <div className="mt-2.5 break-words whitespace-pre-wrap rounded-xl bg-[var(--surface-muted)]/75 px-3.5 py-2.5 text-sm leading-relaxed text-[var(--fg)]">
                      {item.kind === "link" ? (
                        <a
                          href={item.text.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="font-medium text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 transition-colors hover:decoration-[var(--accent)]"
                        >
                          {item.text}
                        </a>
                      ) : (
                        item.text
                      )}
                    </div>
                  )}

                  {item.kind === "image" && downloadUrl && (
                    <div className="mt-2.5 flex min-h-[120px] items-center justify-center overflow-hidden rounded-xl border border-[var(--border)] bg-[var(--surface-muted)]">
                      <img
                        src={downloadUrl}
                        alt={item.fileName || "Shared image"}
                        loading="lazy"
                        className="max-h-72 w-full object-contain"
                      />
                    </div>
                  )}

                  {(item.kind === "file" || item.kind === "image") && (
                    <div className="mt-2 flex items-center gap-2 text-xs text-[var(--fg-muted)]">
                      <span className="truncate font-medium text-[var(--fg-secondary)]">
                        {item.fileName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums">{formatBytes(item.fileSize)}</span>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
