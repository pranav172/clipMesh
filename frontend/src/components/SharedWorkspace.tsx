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

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

function isLikelyCode(text: string): boolean {
  if (text.includes("```")) return true;
  const lines = text.split("\n");
  if (lines.length >= 2) {
    return /[{};=<>]|function |const |let |import |def |class |SELECT |curl /i.test(text);
  }
  return /^(npm |pnpm |git |curl |docker |python |pip |npx |uvicorn )/.test(text.trim());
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
      ? "CONNECTING P2P…"
      : e2eeFingerprint
      ? "E2EE RELAY"
      : "RELAY";

  return (
    <section
      className="safe-area-x relative mx-auto flex w-full max-w-[640px] flex-col gap-6 pb-12 pt-8 sm:pt-10"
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
          className="pointer-events-none fixed inset-4 z-40 flex select-none flex-col items-center justify-center rounded-[8px] border border-dashed border-[var(--accent)] bg-[var(--bg)]/95"
          aria-hidden="true"
        >
          <p className="tech-label text-[var(--accent)]">Drop File to Send</p>
          <p className="mt-1 text-[17px] font-semibold text-[var(--fg)]">{peer.name}</p>
        </div>
      )}

      {/* Connected peer header */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[var(--border)] pb-5">
        <div className="flex min-w-0 items-center gap-3">
          <button
            type="button"
            onClick={onBackToRadar}
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            aria-label="Back to Nearby Devices"
          >
            <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
          <DeviceAvatar type={peer.device_type} size="md" status="paired" />
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-semibold leading-tight tracking-[-0.02em] text-[var(--fg)]">
              {peer.name}
            </h1>
            <p translate="no" className="tech-label mt-0.5 flex flex-wrap items-center gap-x-2 text-[var(--fg-secondary)]">
              <span className="text-[var(--online)]">{routeLabel}</span>
              <span>·</span>
              <span>{peer.os}</span>
              {e2eeFingerprint && (
                <>
                  <span>·</span>
                  <span className="inline-flex items-center gap-1">
                    <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                    {e2eeFingerprint}
                  </span>
                </>
              )}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleTrust}
            aria-pressed={isTrusted}
            className={`inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border px-3 text-[14px] font-medium transition-colors active:translate-y-px ${
              isTrusted
                ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
                : "border-[var(--border)] bg-[var(--surface)] text-[var(--fg)] hover:border-[var(--fg)]"
            }`}
          >
            {isTrusted ? (
              <ShieldCheck className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            ) : (
              <ShieldOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            )}
            <span className="hidden sm:inline">{isTrusted ? "Trusted" : "Trust"}</span>
          </button>

          <button
            type="button"
            onClick={onDisconnect}
            className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--danger)] hover:text-[var(--danger)] active:translate-y-px"
          >
            <Unplug className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            <span>Disconnect</span>
          </button>
        </div>
      </div>

      {/* Multi-device Room switcher */}
      {pairedPeers.length > 1 && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-[8px] border border-[var(--border)] bg-[var(--surface)] p-3"
          role="group"
          aria-label="Paired Devices"
        >
          <span className="tech-label mr-1 text-[var(--fg-secondary)]">Room:</span>
          {pairedPeers.map((p) => {
            const active = !broadcastAll && p.id === peer.id;
            return (
              <button
                key={p.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelectPeer(p)}
                className={`min-h-[36px] rounded-[6px] border px-3 text-[14px] font-medium transition-colors ${
                  active
                    ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]"
                    : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg)]"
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
            className={`ml-auto min-h-[36px] rounded-[6px] border px-3 text-[14px] font-medium transition-colors ${
              broadcastAll
                ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-fg)]"
                : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--accent)]"
            }`}
          >
            All ({pairedPeers.length})
          </button>
        </div>
      )}

      {/* Flat composer */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitDraft();
        }}
        className="overflow-hidden rounded-[8px] border border-[var(--border)] bg-[var(--surface)]"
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
          placeholder={`Type or paste text, link, or drop a file… (${sendShortcut})`}
          className="w-full resize-none bg-transparent px-4 py-3.5 text-[16px] leading-[1.55] text-[var(--fg)] placeholder:text-[var(--fg-secondary)] focus:outline-none"
        />

        {draftError && (
          <p id="clip-composer-error" role="alert" className="px-4 pb-3 text-[14px] text-[var(--danger)]">
            {draftError}
          </p>
        )}

        {transfer && (
          <div className="border-t border-[var(--border)] bg-[var(--bg)] px-4 py-3" aria-live="polite">
            <div className="flex items-center justify-between gap-2">
              <span className="tech-label truncate text-[var(--fg)]">
                {transfer.direction === "sending" ? "Sending" : "Receiving"} · {transfer.fileName}
              </span>
              <div className="flex shrink-0 items-center gap-2">
                <span className="tech-label text-[var(--accent)]">
                  {Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}%
                </span>
                {transfer.direction === "sending" && (
                  <button
                    type="button"
                    onClick={onCancelTransfer}
                    className="inline-flex h-7 w-7 items-center justify-center rounded-[4px] text-[var(--fg-secondary)] hover:text-[var(--danger)]"
                    aria-label="Cancel File Transfer"
                  >
                    <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  </button>
                )}
              </div>
            </div>
            <div
              role="progressbar"
              aria-valuenow={Math.round((transfer.loaded / Math.max(1, transfer.fileSize)) * 100)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="mt-2 h-1.5 w-full rounded-[2px] bg-[var(--border)]"
            >
              <div
                className="h-full origin-left rounded-[2px] bg-[var(--accent)] transition-transform duration-150"
                style={{
                  transform: `scaleX(${Math.min(1, transfer.loaded / Math.max(1, transfer.fileSize))})`,
                }}
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-muted)] px-3 py-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onPasteFromClipboard}
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            >
              <ClipboardPaste className="h-4 w-4 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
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
              className="inline-flex min-h-[44px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--surface)] px-3 text-[14px] font-medium text-[var(--fg)] transition-colors hover:border-[var(--fg)] active:translate-y-px"
            >
              <Paperclip className="h-4 w-4 text-[var(--fg-secondary)]" strokeWidth={1.75} aria-hidden="true" />
              File
            </button>

            <label className="ml-1 inline-flex min-h-[44px] cursor-pointer items-center gap-2 px-1 text-[14px] text-[var(--fg-secondary)] hover:text-[var(--fg)]">
              <input
                type="checkbox"
                checked={autoSyncEnabled}
                onChange={onToggleAutoSync}
                className="h-4 w-4 rounded-[3px] border-[var(--border-strong)] accent-[var(--accent)]"
              />
              Auto-sync
            </label>
          </div>

          <button
            type="submit"
            className="inline-flex min-h-[44px] items-center gap-2 rounded-[6px] bg-[var(--accent)] px-5 text-[15px] font-medium text-[var(--accent-fg)] transition-colors hover:bg-[var(--accent-hover)] active:translate-y-px"
          >
            <Send className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Send
          </button>
        </div>
      </form>

      {/* Shared clipboard stream */}
      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="tech-label text-[var(--fg-secondary)]">
            Shared Clipboard ({String(clips.length).padStart(2, "0")})
          </h2>
          <span className="text-[13px] text-[var(--fg-secondary)]">
            Press {pasteShortcut} anywhere to send
          </span>
        </div>

        {clips.length === 0 ? (
          <div className="rounded-[8px] border border-[var(--border)] bg-[var(--surface)] px-6 py-10 text-center">
            <p className="text-[16px] font-medium text-[var(--fg)]">Ready to share</p>
            <p className="mt-1.5 text-[14px] text-[var(--fg-secondary)]">
              Type above, tap “Paste”, press {pasteShortcut}, or drop any image or file.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border)] rounded-[8px] border border-[var(--border)] bg-[var(--surface)]">
            {clips.map((item) => {
              const isSent = item.direction === "sent";
              const isCopied = copiedId === item.id;
              const downloadUrl = item.objectUrl || item.dataUrl;

              return (
                <li key={item.id} className="clip-list-item animate-clip-in px-4 py-4 sm:px-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2 text-[13px] text-[var(--fg-secondary)]">
                      {item.kind === "link" ? (
                        <Link2 className="h-4 w-4 shrink-0 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
                      ) : item.kind === "image" ? (
                        <ImageIcon className="h-4 w-4 shrink-0 text-[var(--fg-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                      ) : item.kind === "file" ? (
                        <FileText className="h-4 w-4 shrink-0 text-[var(--fg-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                      ) : (
                        <Copy className="h-4 w-4 shrink-0 text-[var(--fg-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                      )}
                      <span className="truncate font-medium text-[var(--fg)]">
                        {isSent ? `Sent to ${peer.name}` : item.fromDeviceName}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="tabular-nums shrink-0">{formatRelativeTime(item.createdAt)}</span>
                      <span translate="no" className="tech-label hidden sm:inline">
                        · {item.transport === "p2p" ? "P2P" : "RELAY"}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {item.text && (
                        <button
                          type="button"
                          onClick={() => handleCopyItem(item)}
                          className={`inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] border px-3 text-[14px] font-medium transition-colors ${
                            isCopied
                              ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
                              : "border-[var(--border)] bg-[var(--bg)] text-[var(--fg)] hover:border-[var(--fg)]"
                          }`}
                        >
                          {isCopied ? (
                            <>
                              <Check className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                              Copied
                            </>
                          ) : (
                            <>
                              <Copy className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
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
                          className="inline-flex h-[38px] w-[38px] items-center justify-center rounded-[6px] border border-[var(--border)] bg-[var(--bg)] text-[var(--accent)] hover:border-[var(--accent)]"
                          aria-label="Open Link in New Tab"
                        >
                          <ExternalLink className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                        </a>
                      )}
                      {downloadUrl && (item.kind === "file" || item.kind === "image") && (
                        <a
                          href={downloadUrl}
                          download={item.fileName || "clipmesh-file"}
                          className="inline-flex min-h-[38px] items-center gap-1.5 rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-3 text-[14px] font-medium text-[var(--fg)] hover:border-[var(--accent)] hover:text-[var(--accent)]"
                        >
                          <Download className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                          Save
                        </a>
                      )}
                    </div>
                  </div>

                  {item.text && (
                    <div className="mt-3 break-words whitespace-pre-wrap rounded-[6px] border border-[var(--border)] bg-[var(--bg)] px-3.5 py-2.5 text-[16px] leading-[1.55] text-[var(--fg)]">
                      {item.kind === "link" ? (
                        <a
                          href={item.text.trim()}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-[var(--accent)] underline decoration-[var(--accent)]/40 underline-offset-2 hover:decoration-[var(--accent)]"
                        >
                          {item.text}
                        </a>
                      ) : HEX_COLOR_RE.test(item.text.trim()) ? (
                        <div className="flex items-center gap-3">
                          <span
                            className="h-7 w-7 shrink-0 rounded-[4px] border border-[var(--border-strong)]"
                            style={{ backgroundColor: item.text.trim() }}
                            aria-hidden="true"
                          />
                          <code translate="no" className="font-mono text-[15px] font-medium uppercase">
                            {item.text.trim()}
                          </code>
                        </div>
                      ) : isLikelyCode(item.text) ? (
                        <pre className="overflow-x-auto font-mono text-[13px] leading-[1.6] text-[var(--fg)]">
                          <code translate="no">{item.text}</code>
                        </pre>
                      ) : (
                        item.text
                      )}
                    </div>
                  )}

                  {item.kind === "image" && downloadUrl && (
                    <div className="mt-3 overflow-hidden rounded-[6px] border border-[var(--border)] bg-[var(--bg)]">
                      <img
                        src={downloadUrl}
                        alt={item.fileName || "Shared image"}
                        loading="lazy"
                        className="max-h-72 w-full object-contain"
                      />
                    </div>
                  )}

                  {(item.kind === "file" || item.kind === "image") && (
                    <p className="mt-2 text-[14px] text-[var(--fg-secondary)]">
                      {item.fileName} · {formatBytes(item.fileSize)}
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
