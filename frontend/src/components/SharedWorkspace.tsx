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
  X,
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
    if (!draft.trim()) {
      setDraftError("Enter text, paste a link, or attach a file.");
      textareaRef.current?.focus();
      return;
    }
    setDraftError(null);
    onSendText(draft);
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
      setTimeout(() => setCopiedId((prev) => (prev === item.id ? null : prev)), 1600);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    Array.from(e.dataTransfer.files).forEach((file) => onSendFile(file));
  };

  const routeLabel =
    channelState === "p2p"
      ? p2pRoute === "turn"
        ? "TURN RELAY"
        : p2pRoute === "lan"
        ? "LAN DIRECT"
        : "DIRECT P2P"
      : channelState === "connecting"
      ? "NEGOTIATING P2P…"
      : e2eeFingerprint
      ? "E2EE RELAY"
      : "WS RELAY";

  return (
    <section
      className="safe-area-x relative mx-auto flex w-full max-w-3xl flex-col gap-5 pb-14 pt-6 sm:px-8 sm:pt-7"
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
      {isDragging && (
        <div
          className="pointer-events-none fixed inset-4 z-40 flex select-none flex-col items-center justify-center rounded-[6px] border border-dashed border-[var(--accent)] bg-[var(--bg)]/95"
          aria-hidden="true"
        >
          <p className="tech-label text-[var(--accent)]">Drop to Send</p>
          <p className="mt-1 text-[16px] font-semibold text-[var(--fg)]">{peer.name}</p>
        </div>
      )}

      {/* Connected Peer Header Strip */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToRadar}
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg-secondary)] transition-colors hover:border-[var(--fg)] hover:text-[var(--fg)]"
            aria-label="Back to Nearby Devices"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
          </button>
          <DeviceAvatar type={peer.device_type} size="md" status="paired" />
          <div className="min-w-0">
            <h1 className="truncate text-[20px] font-semibold leading-tight tracking-[-0.02em] text-[var(--fg)]">
              {peer.name}
            </h1>
            <p translate="no" className="tech-label mt-0.5 flex flex-wrap items-center gap-x-2 text-[var(--fg-muted)]">
              <span className="text-[var(--online)]">{routeLabel}</span>
              <span>/</span>
              <span>{peer.os}</span>
              {e2eeFingerprint && (
                <>
                  <span>/</span>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-2.5 w-2.5" strokeWidth={1.5} aria-hidden="true" />
                    {e2eeFingerprint}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onToggleTrust}
            aria-pressed={isTrusted}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-[4px] border px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] transition-colors ${
              isTrusted
                ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg-secondary)] hover:border-[var(--fg)]"
            }`}
          >
            {isTrusted ? (
              <ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <ShieldOff className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isTrusted ? "Trusted" : "Trust"}</span>
          </button>

          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex min-h-[34px] items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11px] uppercase tracking-[0.06em] text-[var(--fg-secondary)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)]"
          >
            <Unplug className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {/* Multi-device Room Strip */}
      {pairedPeers.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-3 py-2"
          role="group"
          aria-label="Paired Devices"
        >
          <span className="tech-label mr-1 text-[var(--fg-muted)]">
            Room ({String(pairedPeers.length).padStart(2, "0")}):
          </span>
          {pairedPeers.map((p) => {
            const active = !broadcastAll && p.id === peer.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPeer(p)}
                className={`min-h-[28px] rounded-[3px] border px-2.5 font-mono text-[11px] uppercase tracking-[0.05em] transition-colors ${
                  active
                    ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg-secondary)] hover:border-[var(--fg)]"
                }`}
              >
                {p.name}
              </button>
            );
          })}
          <button
            type="button"
            aria-pressed={broadcastAll}
            onClick={onToggleBroadcastAll}
            className={`ml-auto min-h-[28px] rounded-[3px] border px-2.5 font-mono text-[11px] uppercase tracking-[0.05em] transition-colors ${
              broadcastAll
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--accent)]"
            }`}
          >
            All ({pairedPeers.length})
          </button>
        </div>
      )}

      {/* Flat Industrial Composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitDraft();
        }}
        className="overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface)]"
        noValidate
      >
        <label htmlFor="clip-composer" className="sr-only">
          Text or link to send to {peer.name}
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
          placeholder={`Paste or type text, URL, or drop a file… (${sendShortcut})`}
          className="w-full resize-none bg-transparent px-4 py-3 text-base leading-relaxed text-[var(--fg)] placeholder:text-[var(--fg-muted)] focus:outline-none sm:text-[14px]"
        />

        {draftError && (
          <p id="clip-composer-error" role="alert" className="px-4 pb-2 text-[12px] text-[var(--danger)]">
            {draftError}
          </p>
        )}

        {transfer && (
          <div className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-2.5" aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <span className="tech-label truncate text-[var(--fg-secondary)]">
                {transfer.direction === "sending" ? "TX" : "RX"} / {transfer.fileName}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="tech-label text-[var(--accent)]">
                  {Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}%
                </span>
                {transfer.direction === "sending" && (
                  <button
                    type="button"
                    onClick={onCancelTransfer}
                    className="inline-flex h-5 w-5 items-center justify-center rounded-[2px] text-[var(--fg-muted)] hover:text-[var(--danger)]"
                    aria-label="Cancel File Transfer"
                  >
                    <X className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div
              role="progressbar"
              aria-valuenow={Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-1.5 h-1 w-full bg-[var(--border)]"
            >
              <div
                className="h-full origin-left bg-[var(--accent)] transition-transform duration-150"
                style={{
                  transform: `scaleX(${Math.min(1, transfer.loaded / Math.max(1, transfer.fileSize))})`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={onPasteFromClipboard}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[30px]"
            >
              <ClipboardPaste className="h-3.5 w-3.5 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
              Paste
            </button>

            <input
              ref={fileInputRef}
              id="clip-file-input"
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                Array.from(e.target.files || []).forEach((f) => onSendFile(f));
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--fg)] transition-colors hover:border-[var(--fg)] sm:min-h-[30px]"
            >
              <Paperclip className="h-3.5 w-3.5 text-[var(--fg-secondary)]" strokeWidth={1.5} aria-hidden="true" />
              File
            </button>

            <label className="ml-1 inline-flex min-h-[30px] cursor-pointer items-center gap-1.5 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--fg-muted)] hover:text-[var(--fg)]">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={onToggleAutoSync}
                className="h-3.5 w-3.5 rounded-[2px] border-[var(--border-strong)] accent-[var(--accent)]"
              />
              Auto
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-[4px] bg-[var(--accent)] px-3.5 font-mono text-[11px] font-medium uppercase tracking-[0.06em] text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] sm:min-h-[30px]"
          >
            <Send className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
            Send
          </button>
        </div>
      </form>

      {/* Shared Clipboard Stream (flat ruled rows) */}
      <div className="overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-muted)] px-4 py-2">
          <span className="tech-label text-[var(--fg-muted)]">
            Shared Clipboard — {String(clips.length).padStart(2, "0")}
          </span>
          <span className="tech-label text-[var(--fg-muted)]">
            {pasteShortcut} Anywhere
          </span>
        </div>

        {clips.length === 0 ? (
          <div className="px-4 py-10 text-center">
            <p className="text-[14px] font-medium text-[var(--fg)]">
              Ready to exchange
            </p>
            <p className="mt-1 text-[13px] text-[var(--fg-muted)]">
              Type above, press {pasteShortcut}, tap “Paste”, or drop any file (up to 1.2&nbsp;MB on
              relay, streaming on direct <span translate="no">P2P</span>).
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)]">
            {clips.map((item) => {
              const isSent = item.direction === "sent";
              const isCopied = copiedId === item.id;
              const downloadUrl = item.objectUrl || item.dataUrl;

              return (
                <li key={item.id} className="clip-list-item animate-clip-in px-4 py-3.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {item.kind === "link" ? (
                        <Link2 className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]" strokeWidth={1.5} aria-hidden="true" />
                      ) : item.kind === "image" ? (
                        <ImageIcon className="h-3.5 w-3.5 shrink-0 text-[var(--fg-secondary)]" strokeWidth={1.5} aria-hidden="true" />
                      ) : item.kind === "file" ? (
                        <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--fg-secondary)]" strokeWidth={1.5} aria-hidden="true" />
                      ) : (
                        <Copy className="h-3.5 w-3.5 shrink-0 text-[var(--fg-muted)]" strokeWidth={1.5} aria-hidden="true" />
                      )}
                      <span translate="no" className="tech-label truncate text-[var(--fg-muted)]">
                        {isSent ? `TX → ${peer.name}` : `RX ← ${item.fromDeviceName}`} /{" "}
                        {formatRelativeTime(item.createdAt)} /{" "}
                        {item.transport === "p2p" ? "P2P" : "RELAY"}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {item.text && (
                        <button
                          type="button"
                          onClick={() => handleCopyItem(item)}
                          className={`inline-flex min-h-[28px] items-center gap-1 rounded-[4px] border px-2 font-mono text-[11px] uppercase tracking-[0.05em] transition-colors ${
                            isCopied
                              ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg)]"
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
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
                          className="inline-flex h-[28px] w-[28px] items-center justify-center rounded-[4px] border border-[var(--border)] bg-[var(--bg)] text-[var(--accent)] hover:border-[var(--accent)]"
                          aria-label="Open Link in New Tab"
                        >
                          <ExternalLink className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                        </a>
                      )}
                      {downloadUrl && (item.kind === "file" || item.kind === "image") && (
                        <a
                          href={downloadUrl}
                          download={item.fileName || "clipmesh-file"}
                          className="inline-flex min-h-[28px] items-center gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-2 font-mono text-[11px] uppercase tracking-[0.05em] text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          <Download className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                          Save
                        </a>
                      )}
                    </div>
                  </div>

                  {item.text && (
                    <div className="mt-2 break-words whitespace-pre-wrap rounded-[4px] border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-[14px] leading-relaxed text-[var(--fg)]">
                      {item.kind === "link" ? (
                        <a
                          href={item.text.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
                        >
                          {item.text}
                        </a>
                      ) : (
                        item.text
                      )}
                    </div>
                  )}

                  {item.kind === "image" && downloadUrl && (
                    <div className="mt-2 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg)]">
                      <img
                        src={downloadUrl}
                        alt={item.fileName || "Shared image"}
                        loading="lazy"
                        className="max-h-72 w-full object-contain"
                      />
                    </div>
                  )}

                  {(item.kind === "file" || item.kind === "image") && (
                    <p className="tech-label mt-1.5 text-[var(--fg-muted)]">
                      {item.fileName} / {formatBytes(item.fileSize)}
                    </p>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
