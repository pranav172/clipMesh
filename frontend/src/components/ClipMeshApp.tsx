"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClipItem,
  DiscoveredDevice,
  LocalDeviceProfile,
  P2PRoute,
  PairingRequestState,
  PeerChannelState,
  ServerConnectionState,
  ToastItem,
  TransferProgress,
} from "@/types/clipmesh";
import {
  HISTORY_STORAGE_KEY,
  THEME_STORAGE_KEY,
  loadAutoSyncPreference,
  loadOrCreateDeviceProfile,
  loadTrustedIds,
  saveAutoSyncPreference,
  saveDeviceProfile,
  saveTrustedIds,
} from "@/lib/device";
import {
  buildTextClipPayload,
  computeTextHash,
  createClipId,
  serializeHistoryForStorage,
} from "@/lib/protocol";
import {
  queryClipboardReadPermission,
  readClipboardTextSafely,
  writeClipboardTextSafely,
} from "@/lib/clipboard";
import { SignalingClient } from "@/lib/wsClient";
import { PeerConnectionManager } from "@/lib/webrtc";
import { SessionE2EE, type EncryptedEnvelope } from "@/lib/e2ee";
import {
  playIncomingChime,
  requestNotificationPermission,
  showBackgroundNotification,
} from "@/lib/notify";
import { AppHeader } from "./AppHeader";
import { RadarDiscovery } from "./RadarDiscovery";
import { PairCodeModal, PairingApprovalModal } from "./PairingModal";
import { SharedWorkspace } from "./SharedWorkspace";
import { HistoryPanel } from "./HistoryPanel";
import { ToastStack } from "./ToastStack";

const MAX_RELAY_FILE_BYTES = 1.2 * 1024 * 1024; // 1.2 MB safe relay fallback; larger files require WebRTC P2P

export function ClipMeshApp() {
  const [hydrated, setHydrated] = useState(false);
  const [profile, setProfile] = useState<LocalDeviceProfile>({
    id: "pending-id",
    name: "This Device",
    os: "Browser",
    browser: "Web",
    device_type: "laptop",
    avatar_color: "#2563EB",
    trusted_ids: [],
  });
  const [theme, setTheme] = useState<"light" | "dark">("light");
  const [serverState, setServerState] = useState<ServerConnectionState>("connecting");
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [pairPin, setPairPin] = useState<string | null>(null);
  const [devices, setDevices] = useState<DiscoveredDevice[]>([]);
  const [pairedPeers, setPairedPeers] = useState<DiscoveredDevice[]>([]);
  const [broadcastAll, setBroadcastAll] = useState(false);
  const [activePeer, setActivePeer] = useState<DiscoveredDevice | null>(null);
  const [showRadarWhilePaired, setShowRadarWhilePaired] = useState(false);
  const [peerChannelState, setPeerChannelState] = useState<PeerChannelState>("idle");
  const [p2pRoute, setP2pRoute] = useState<P2PRoute>(undefined);
  const [e2eeFingerprints, setE2eeFingerprints] = useState<Record<string, string>>({});
  const [pairingRequest, setPairingRequest] = useState<PairingRequestState | null>(null);
  const [pendingTargetId, setPendingTargetId] = useState<string | null>(null);
  const [pairModalOpen, setPairModalOpen] = useState(false);
  const [pairModalTab, setPairModalTab] = useState<"show" | "enter">("show");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [history, setHistory] = useState<ClipItem[]>([]);
  const [transfer, setTransfer] = useState<TransferProgress | null>(null);
  const [trustedIds, setTrustedIds] = useState<string[]>([]);
  const [autoSyncEnabled, setAutoSyncEnabled] = useState(true);
  const [discoveryEnabled, setDiscoveryEnabled] = useState(true);
  const [toasts, setToasts] = useState<ToastItem[]>([]);

  const wsRef = useRef<SignalingClient | null>(null);
  const rtcRef = useRef<PeerConnectionManager | null>(null);
  const e2eeRef = useRef<SessionE2EE>(new SessionE2EE());
  const profileRef = useRef<LocalDeviceProfile>(profile);
  const activePeerRef = useRef<DiscoveredDevice | null>(null);
  const pairedPeersRef = useRef<DiscoveredDevice[]>([]);
  const broadcastAllRef = useRef(false);
  const trustedIdsRef = useRef<string[]>([]);
  const autoSyncRef = useRef(true);
  const lastSyncedHashRef = useRef<string | null>(null);
  const pendingQrPinRef = useRef<string | null>(null);
  const pendingTrustOnAcceptRef = useRef<boolean>(false);
  const pendingSharedTextRef = useRef<string | null>(null);

  profileRef.current = profile;
  activePeerRef.current = activePeer;
  pairedPeersRef.current = pairedPeers;
  broadcastAllRef.current = broadcastAll;
  trustedIdsRef.current = trustedIds;
  autoSyncRef.current = autoSyncEnabled;

  const pushToast = useCallback(
    (
      title: string,
      tone: ToastItem["tone"] = "info",
      description?: string,
      action?: { label: string; onAction: () => void }
    ) => {
      const id = createClipId();
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          title,
          description,
          tone,
          actionLabel: action?.label,
          onAction: action?.onAction,
        },
      ]);
      setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, action ? 6000 : 4000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const appendClip = useCallback((clip: ClipItem) => {
    setHistory((prev) => {
      // Suppress immediate identical echo
      const duplicateRecent = prev.slice(0, 3).some(
        (existing) =>
          existing.id === clip.id ||
          (existing.hash === clip.hash &&
            existing.kind === clip.kind &&
            existing.direction === clip.direction &&
            Date.now() - new Date(existing.createdAt).getTime() < 2500)
      );
      if (duplicateRecent) return prev;
      const next = [clip, ...prev].slice(0, 100);
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, serializeHistoryForStorage(next));
      } catch {
        // Ignore storage quota errors
      }
      return next;
    });
  }, []);

  const handleIncomingClip = useCallback(
    async (clip: ClipItem) => {
      if (clip.text) {
        lastSyncedHashRef.current = clip.hash;
        await writeClipboardTextSafely(clip.text);
      }
      appendClip(clip);
      playIncomingChime();
      showBackgroundNotification(
        `ClipMesh · From ${clip.fromDeviceName}`,
        clip.text || clip.fileName || "New clip received"
      );
      pushToast(
        clip.kind === "link"
          ? "Link received"
          : clip.kind === "image"
          ? "Image received"
          : clip.kind === "file"
          ? "File received"
          : "Clipboard updated",
        "success",
        `From ${clip.fromDeviceName}`
      );
    },
    [appendClip, pushToast]
  );

  const sendClipToTarget = useCallback(
    async (clip: ClipItem, targetPeer: DiscoveredDevice): Promise<boolean> => {
      const p2pReady =
        rtcRef.current?.getPeerId() === targetPeer.id && rtcRef.current.isDataChannelOpen();
      if (p2pReady && rtcRef.current) {
        if (rtcRef.current.sendClip({ ...clip, toDeviceId: targetPeer.id, transport: "p2p" })) {
          return true;
        }
      }
      if (!wsRef.current) return false;
      const relayClip: ClipItem = { ...clip, toDeviceId: targetPeer.id, transport: "relay" };
      if (e2eeRef.current.hasPeerKey(targetPeer.id)) {
        const encrypted = await e2eeRef.current.encryptJson(targetPeer.id, relayClip);
        if (encrypted) {
          return wsRef.current.send("clip_relay", {
            target_device_id: targetPeer.id,
            clip_id: relayClip.id,
            encrypted,
          });
        }
      }
      return wsRef.current.send("clip_relay", {
        target_device_id: targetPeer.id,
        clip: relayClip,
      });
    },
    []
  );

  const sendTextClip = useCallback(
    (text: string) => {
      const active = activePeerRef.current;
      const trimmed = text;
      if (!active || !trimmed.trim()) return;

      const targets =
        broadcastAllRef.current && pairedPeersRef.current.length > 1
          ? pairedPeersRef.current
          : [active];

      const hash = computeTextHash(trimmed);
      lastSyncedHashRef.current = hash;

      const p2pReady = Boolean(rtcRef.current?.isDataChannelOpen());
      const clip = buildTextClipPayload(
        trimmed,
        profileRef.current.id,
        profileRef.current.name,
        active.id,
        p2pReady && targets.length === 1 ? "p2p" : "relay"
      );

      void Promise.all(targets.map((peer) => sendClipToTarget(clip, peer))).then((results) => {
        if (results.some(Boolean)) {
          appendClip(clip);
          const count = results.filter(Boolean).length;
          pushToast(
            targets.length > 1
              ? `Sent to ${count} devices`
              : clip.kind === "link"
              ? "Link sent"
              : `Sent to ${active.name}`,
            "success",
            e2eeRef.current.hasPeerKey(active.id) && clip.transport === "relay"
              ? "E2EE encrypted relay"
              : clip.transport === "p2p"
              ? "Direct P2P"
              : "Encrypted relay"
          );
        } else {
          pushToast("Unable to send clip", "danger", "Check your connection & try again.");
        }
      });
    },
    [appendClip, pushToast, sendClipToTarget]
  );

  const sendFileClip = useCallback(
    async (file: File) => {
      const peer = activePeerRef.current;
      if (!peer) {
        pushToast("Connect to a device first", "warning", "Pair with a device before sharing files.");
        return;
      }

      // Prefer WebRTC DataChannel for zero-server P2P file streaming
      if (rtcRef.current?.isDataChannelOpen()) {
        try {
          const sentClip = await rtcRef.current.sendFile(
            file,
            profileRef.current.id,
            profileRef.current.name
          );
          if (sentClip) {
            appendClip(sentClip);
            pushToast("File sent over P2P", "success", file.name);
            return;
          }
        } catch {
          // Fall through to relay check
        }
      }

      if (file.size > MAX_RELAY_FILE_BYTES) {
        pushToast(
          "Direct P2P required for large files",
          "warning",
          "Files over 1.2 MB require an open WebRTC channel."
        );
        return;
      }

      // Fallback relay for small images/files via base64 data URL
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = typeof reader.result === "string" ? reader.result : "";
        if (!dataUrl || !wsRef.current) return;
        const isImage = (file.type || "").startsWith("image/");
        const clip: ClipItem = {
          id: createClipId(),
          kind: isImage ? "image" : "file",
          fileName: file.name,
          fileSize: file.size,
          mimeType: file.type || "application/octet-stream",
          dataUrl,
          fromDeviceId: profileRef.current.id,
          fromDeviceName: profileRef.current.name,
          toDeviceId: peer.id,
          direction: "sent",
          transport: "relay",
          createdAt: new Date().toISOString(),
          hash: computeTextHash(`${file.name}:${file.size}`),
        };
        const sent = wsRef.current.send("clip_relay", {
          target_device_id: peer.id,
          clip,
        });
        if (sent) {
          appendClip(clip);
          pushToast(isImage ? "Image sent" : "File sent", "success", "Encrypted relay");
        }
      };
      reader.readAsDataURL(file);
    },
    [appendClip, pushToast]
  );

  const handlePasteFromClipboard = useCallback(async () => {
    const result = await readClipboardTextSafely();
    if (!result.ok) {
      pushToast("Clipboard access needed", "warning", result.error);
      return;
    }
    if (!result.text.trim()) {
      pushToast("Clipboard is empty", "info", "Copy some text or a link first.");
      return;
    }
    sendTextClip(result.text);
  }, [pushToast, sendTextClip]);

  // Hydrate local identity, theme, history, QR query param, and register SW
  useEffect(() => {
    const loadedProfile = loadOrCreateDeviceProfile();
    const loadedTrusted = loadTrustedIds();
    loadedProfile.trusted_ids = loadedTrusted;
    setProfile(loadedProfile);
    setTrustedIds(loadedTrusted);
    setAutoSyncEnabled(loadAutoSyncPreference());

    const isDark = document.documentElement.classList.contains("dark");
    setTheme(isDark ? "dark" : "light");

    try {
      const savedHistory = window.localStorage.getItem(HISTORY_STORAGE_KEY);
      if (savedHistory) {
        const parsed = JSON.parse(savedHistory);
        if (Array.isArray(parsed)) setHistory(parsed);
      }
    } catch {
      // Ignore corrupt history
    }

    const params = new URLSearchParams(window.location.search);
    let urlChanged = false;
    const qrPin = params.get("pair");
    if (qrPin && /^\d{6}$/.test(qrPin.replace(/\D/g, ""))) {
      pendingQrPinRef.current = qrPin.replace(/\D/g, "");
      params.delete("pair");
      urlChanged = true;
    }

    // Android PWA Share Target (?title=&text=&url=)
    const sharedParts = [params.get("url"), params.get("text"), params.get("title")]
      .map((s) => s?.trim())
      .filter(Boolean) as string[];
    if (sharedParts.length > 0) {
      pendingSharedTextRef.current = Array.from(new Set(sharedParts)).join("\n");
      params.delete("title");
      params.delete("text");
      params.delete("url");
      urlChanged = true;
    }

    if (urlChanged) {
      const cleanUrl =
        window.location.pathname + (params.toString() ? `?${params.toString()}` : "");
      window.history.replaceState({}, "", cleanUrl);
    }

    if ("serviceWorker" in navigator) {
      navigator.serviceWorker.register("/sw.js").catch(() => {
        // SW registration optional in dev
      });
    }

    setHydrated(true);
  }, []);

  // Connect Signaling WebSocket + WebRTC Manager once hydrated
  useEffect(() => {
    if (!hydrated) return;

    const ws = new SignalingClient();
    wsRef.current = ws;

    const rtc = new PeerConnectionManager({
      sendSignal: (type, payload) => {
        ws.send(type, payload);
      },
      onStateChange: (peerId, state, route) => {
        if (activePeerRef.current?.id === peerId) {
          setPeerChannelState(state);
          setP2pRoute(route);
        }
      },
      onClipReceived: (_peerId, clip) => {
        void handleIncomingClip(clip);
      },
      onTransferProgress: (progress) => {
        setTransfer(progress);
      },
    });
    rtcRef.current = rtc;

    ws.setOnOpen(() => {
      ws.send("register", {
        ...profileRef.current,
        trusted_ids: trustedIdsRef.current,
      });
    });

    const unsubStatus = ws.onStatus((state) => {
      setServerState(state);
    });

    const unsubLatency = ws.onLatency((ms) => {
      setLatencyMs(ms);
    });

    const unsubMsg = ws.onMessage((msg) => {
      const p = msg.payload || {};

      switch (msg.type) {
        case "registered": {
          setPairPin(String(p.pair_pin || ""));
          setDevices(Array.isArray(p.devices) ? (p.devices as DiscoveredDevice[]) : []);
          if (pendingQrPinRef.current) {
            const code = pendingQrPinRef.current;
            pendingQrPinRef.current = null;
            ws.send("pair_by_pin", { pin: code, via: "qr" });
            pushToast("Sending QR pairing request…", "info");
          }
          break;
        }
        case "pin_updated": {
          setPairPin(String(p.pair_pin || ""));
          pushToast("Pairing code refreshed", "info");
          break;
        }
        case "devices_updated": {
          const list = Array.isArray(p.devices) ? (p.devices as DiscoveredDevice[]) : [];
          setDevices(list);
          // Keep activePeer metadata synced if online
          const current = activePeerRef.current;
          if (current) {
            const updated = list.find((d) => d.id === current.id);
            if (updated) setActivePeer(updated);
          }
          break;
        }
        case "pair_incoming": {
          const from = p.from_device as DiscoveredDevice;
          playIncomingChime();
          showBackgroundNotification(
            "ClipMesh · Pairing Request",
            `${from.name} wants to connect (code ${String(p.verification_code || "")}).`
          );
          setPairingRequest({
            requestId: String(p.request_id),
            direction: "incoming",
            device: from,
            verificationCode: String(p.verification_code || ""),
            via: (p.via as PairingRequestState["via"]) || "nearby",
          });
          break;
        }
        case "pair_sent": {
          const target = p.target_device as DiscoveredDevice;
          setPendingTargetId(target.id);
          setPairingRequest({
            requestId: String(p.request_id),
            direction: "outgoing",
            device: target,
            verificationCode: String(p.verification_code || ""),
            via: (p.via as PairingRequestState["via"]) || "nearby",
          });
          break;
        }
        case "pair_accepted": {
          const peer = p.peer as DiscoveredDevice;
          const role = p.role === "responder" ? "responder" : "initiator";
          setPendingTargetId(null);
          setPairingRequest(null);
          setPairedPeers((prev) => {
            const exists = prev.some((d) => d.id === peer.id);
            return exists ? prev.map((d) => (d.id === peer.id ? peer : d)) : [...prev, peer];
          });
          setActivePeer(peer);
          setShowRadarWhilePaired(false);
          if (pendingTrustOnAcceptRef.current) {
            pendingTrustOnAcceptRef.current = false;
            const nextTrusted = Array.from(new Set([...trustedIdsRef.current, peer.id]));
            setTrustedIds(nextTrusted);
            saveTrustedIds(nextTrusted);
            ws.send("update_profile", { trusted_ids: nextTrusted });
          }
          pushToast(
            p.auto ? `Reconnected with ${peer.name}` : `Connected to ${peer.name}`,
            "success",
            "Establishing direct peer-to-peer channel…"
          );
          // Exchange ephemeral ECDH public key for E2EE relay fallback
          void e2eeRef.current.ensureKeyPair().then((pubKey) => {
            if (pubKey) {
              ws.send("e2ee_pubkey", { target_device_id: peer.id, pubkey: pubKey });
            }
          });
          void rtc.startConnection(peer.id, role);
          // Flush any content shared into the installed PWA via Share Target
          if (pendingSharedTextRef.current) {
            const shared = pendingSharedTextRef.current;
            pendingSharedTextRef.current = null;
            setTimeout(() => sendTextClip(shared), 250);
          }
          break;
        }
        case "e2ee_pubkey": {
          const fromId = String(p.from_device_id || "");
          const remotePub = String(p.pubkey || "");
          if (fromId && remotePub) {
            void e2eeRef.current.derivePeerSecret(fromId, remotePub).then((fp) => {
              if (fp) {
                setE2eeFingerprints((prev) => ({ ...prev, [fromId]: fp }));
              }
            });
          }
          break;
        }
        case "pair_rejected": {
          setPendingTargetId(null);
          setPairingRequest(null);
          pushToast(
            "Request declined",
            "warning",
            `${String(p.by_device_name || "Device")} declined the connection.`
          );
          break;
        }
        case "peer_disconnected": {
          const peerId = String(p.peer_id || "");
          e2eeRef.current.forgetPeer(peerId);
          setE2eeFingerprints((prev) => {
            const copy = { ...prev };
            delete copy[peerId];
            return copy;
          });
          setPairedPeers((prev) => prev.filter((d) => d.id !== peerId));
          if (activePeerRef.current?.id === peerId) {
            rtc.close();
            const name = activePeerRef.current.name;
            setActivePeer(null);
            setPeerChannelState("idle");
            setP2pRoute(undefined);
            setShowRadarWhilePaired(false);
            pushToast(
              `${name} disconnected`,
              "info",
              p.reason === "unpaired" ? "Session ended." : "It will reappear when back online."
            );
          }
          break;
        }
        case "webrtc_offer": {
          void rtc.handleOffer(
            String(p.from_device_id),
            p.sdp as RTCSessionDescriptionInit
          );
          break;
        }
        case "webrtc_answer": {
          void rtc.handleAnswer(
            String(p.from_device_id),
            p.sdp as RTCSessionDescriptionInit
          );
          break;
        }
        case "webrtc_ice": {
          void rtc.handleIceCandidate(
            String(p.from_device_id),
            p.candidate as RTCIceCandidateInit
          );
          break;
        }
        case "clip_received": {
          const fromId = String(p.from_device_id || "");
          if (p.encrypted && typeof p.encrypted === "object") {
            void e2eeRef.current
              .decryptJson<ClipItem>(fromId, p.encrypted as EncryptedEnvelope)
              .then((decrypted) => {
                if (decrypted) {
                  void handleIncomingClip({
                    ...decrypted,
                    direction: "received",
                    transport: "relay",
                  });
                } else {
                  pushToast(
                    "Could not decrypt relayed clip",
                    "warning",
                    "Reconnect devices to refresh encryption keys."
                  );
                }
              });
            break;
          }
          const clip = p.clip as ClipItem;
          void handleIncomingClip({
            ...clip,
            direction: "received",
            transport: "relay",
          });
          break;
        }
        case "error": {
          setPendingTargetId(null);
          pushToast("Action failed", "danger", String(p.message || "Unexpected error."));
          break;
        }
      }
    });

    ws.connect();

    const handleOnline = () => ws.reconnectNow();
    window.addEventListener("online", handleOnline);

    return () => {
      window.removeEventListener("online", handleOnline);
      unsubStatus();
      unsubLatency();
      unsubMsg();
      rtc.close();
      ws.disconnect();
    };
  }, [hydrated, handleIncomingClip, pushToast]);

  // Global Ctrl+V / Cmd+V instant share handler when paired (outside text inputs)
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      if (!activePeerRef.current) return;
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }

      const items = Array.from(e.clipboardData?.items || []);
      const imageItem = items.find((it) => it.type.startsWith("image/"));
      if (imageItem) {
        const file = imageItem.getAsFile();
        if (file) {
          e.preventDefault();
          void sendFileClip(file);
          return;
        }
      }

      const text = e.clipboardData?.getData("text/plain");
      if (text && text.trim()) {
        e.preventDefault();
        sendTextClip(text);
      }
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [sendFileClip, sendTextClip]);

  // Focus-based clipboard auto-sync (respects browser security model & prevents loops)
  useEffect(() => {
    const onFocus = async () => {
      if (!autoSyncRef.current || !activePeerRef.current) return;
      const perm = await queryClipboardReadPermission();
      if (perm !== "granted") return;
      const res = await readClipboardTextSafely();
      if (!res.ok || !res.text.trim()) return;
      const hash = computeTextHash(res.text);
      if (hash === lastSyncedHashRef.current) return;
      sendTextClip(res.text);
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [sendTextClip]);

  const handleToggleTheme = () => {
    const next = theme === "dark" ? "light" : "dark";
    setTheme(next);
    document.documentElement.classList.toggle("dark", next === "dark");
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Ignore
    }
  };

  const handleRenameSelf = (newName: string) => {
    const updated = { ...profile, name: newName };
    setProfile(updated);
    saveDeviceProfile(updated);
    wsRef.current?.send("update_profile", { name: newName });
    pushToast("Device renamed", "success", newName);
  };

  const handleConnectDevice = (device: DiscoveredDevice) => {
    if (device.paired) {
      setActivePeer(device);
      setShowRadarWhilePaired(false);
      return;
    }
    setPendingTargetId(device.id);
    wsRef.current?.send("pair_request", {
      target_device_id: device.id,
      via: device.network_hint === "trusted" ? "trusted" : "nearby",
      auto_if_trusted: true,
    });
  };

  const handleAcceptPairing = (requestId: string, trust: boolean) => {
    pendingTrustOnAcceptRef.current = trust;
    void requestNotificationPermission();
    wsRef.current?.send("pair_accept", { request_id: requestId });
  };

  const handleRejectPairing = (requestId: string) => {
    wsRef.current?.send("pair_reject", { request_id: requestId });
    setPairingRequest(null);
    setPendingTargetId(null);
  };

  const handleSubmitPin = (pin: string) => {
    wsRef.current?.send("pair_by_pin", { pin, via: "pin" });
  };

  const handleDisconnect = () => {
    if (!activePeer) return;
    wsRef.current?.send("unpair", { peer_id: activePeer.id });
    e2eeRef.current.forgetPeer(activePeer.id);
    setPairedPeers((prev) => prev.filter((d) => d.id !== activePeer.id));
    rtcRef.current?.close();
    setActivePeer(null);
    setPeerChannelState("idle");
    setP2pRoute(undefined);
    setBroadcastAll(false);
    setShowRadarWhilePaired(false);
    pushToast("Disconnected", "info");
  };

  const handleToggleTrust = () => {
    if (!activePeer) return;
    const isCurrentlyTrusted = trustedIds.includes(activePeer.id);
    const next = isCurrentlyTrusted
      ? trustedIds.filter((id) => id !== activePeer.id)
      : [...trustedIds, activePeer.id];
    setTrustedIds(next);
    saveTrustedIds(next);
    wsRef.current?.send("update_profile", { trusted_ids: next });
    pushToast(
      isCurrentlyTrusted ? "Removed from trusted devices" : "Device trusted",
      "success",
      isCurrentlyTrusted ? undefined : "Reconnects automatically next time."
    );
  };

  const handleToggleAutoSync = () => {
    const next = !autoSyncEnabled;
    setAutoSyncEnabled(next);
    saveAutoSyncPreference(next);
  };

  const handleToggleDiscovery = () => {
    setDiscoveryEnabled((prev) => {
      const next = !prev;
      if (next) {
        wsRef.current?.reconnectNow();
        pushToast("Discovery resumed", "info");
      } else {
        pushToast("Discovery paused", "info", "Existing paired sessions stay open.");
      }
      return next;
    });
  };

  // Keep document title synchronized with connection context
  useEffect(() => {
    if (activePeer && !showRadarWhilePaired) {
      document.title = `ClipMesh — Connected to ${activePeer.name}`;
    } else if (pairingRequest?.direction === "incoming") {
      document.title = `(${pairingRequest.device.name}) Pairing Request — ClipMesh`;
    } else {
      document.title = "ClipMesh — Instant Cross-Device Clipboard";
    }
  }, [activePeer, showRadarWhilePaired, pairingRequest]);

  const handleDeleteHistoryItem = (id: string) => {
    setHistory((prev) => {
      const removed = prev.find((item) => item.id === id);
      const removedIdx = prev.findIndex((item) => item.id === id);
      const next = prev.filter((item) => item.id !== id);
      try {
        window.localStorage.setItem(HISTORY_STORAGE_KEY, serializeHistoryForStorage(next));
      } catch {
        // Ignore
      }
      if (removed) {
        pushToast("Clip removed", "info", undefined, {
          label: "Undo",
          onAction: () => {
            setHistory((cur) => {
              const restored = [...cur];
              restored.splice(Math.max(0, removedIdx), 0, removed);
              try {
                window.localStorage.setItem(
                  HISTORY_STORAGE_KEY,
                  serializeHistoryForStorage(restored)
                );
              } catch {
                // Ignore
              }
              return restored;
            });
          },
        });
      }
      return next;
    });
  };

  const handleClearHistory = () => {
    const snapshot = [...history];
    setHistory([]);
    try {
      window.localStorage.removeItem(HISTORY_STORAGE_KEY);
    } catch {
      // Ignore
    }
    pushToast("History cleared", "info", "All local clips were removed.", {
      label: "Undo",
      onAction: () => {
        setHistory(snapshot);
        try {
          window.localStorage.setItem(
            HISTORY_STORAGE_KEY,
            serializeHistoryForStorage(snapshot)
          );
        } catch {
          // Ignore
        }
      },
    });
  };

  const activePeerClips = useMemo(() => {
    if (!activePeer) return history;
    return history.filter(
      (item) => item.fromDeviceId === activePeer.id || item.toDeviceId === activePeer.id
    );
  }, [history, activePeer]);

  return (
    <div className="flex min-h-screen flex-col bg-[var(--bg)] text-[var(--fg)]">
      <AppHeader
        serverState={serverState}
        latencyMs={latencyMs}
        pairedCount={pairedPeers.length}
        deviceCount={devices.length}
        discoveryEnabled={discoveryEnabled}
        historyCount={history.length}
        theme={theme}
        onToggleTheme={handleToggleTheme}
        onOpenPairModal={() => {
          setPairModalTab("show");
          setPairModalOpen(true);
        }}
        onOpenHistory={() => setHistoryOpen(true)}
        onReconnect={() => wsRef.current?.reconnectNow()}
      />

      <main id="main-content" className="min-w-0 flex-1 outline-none" tabIndex={-1}>
        {activePeer && !showRadarWhilePaired ? (
          <SharedWorkspace
            peer={activePeer}
            pairedPeers={pairedPeers}
            broadcastAll={broadcastAll}
            channelState={peerChannelState}
            p2pRoute={p2pRoute}
            e2eeFingerprint={e2eeFingerprints[activePeer.id] || null}
            clips={activePeerClips}
            transfer={transfer}
            isTrusted={trustedIds.includes(activePeer.id)}
            autoSyncEnabled={autoSyncEnabled}
            onSelectPeer={(peer) => {
              setBroadcastAll(false);
              setActivePeer(peer);
            }}
            onToggleBroadcastAll={() => setBroadcastAll((prev) => !prev)}
            onCancelTransfer={() => rtcRef.current?.cancelActiveSend()}
            onToggleAutoSync={handleToggleAutoSync}
            onToggleTrust={handleToggleTrust}
            onSendText={sendTextClip}
            onSendFile={sendFileClip}
            onPasteFromClipboard={handlePasteFromClipboard}
            onBackToRadar={() => setShowRadarWhilePaired(true)}
            onDisconnect={handleDisconnect}
          />
        ) : (
          <RadarDiscovery
            me={profile}
            devices={devices}
            history={history}
            serverState={serverState}
            pairPin={pairPin}
            pendingTargetId={pendingTargetId}
            trustedIds={trustedIds}
            discoveryEnabled={discoveryEnabled}
            onToggleDiscovery={handleToggleDiscovery}
            onConnectDevice={handleConnectDevice}
            onRenameSelf={handleRenameSelf}
            onOpenPairModal={(tab = "show") => {
              setPairModalTab(tab);
              setPairModalOpen(true);
            }}
            onOpenHistory={() => setHistoryOpen(true)}
            onReconnect={() => wsRef.current?.reconnectNow()}
          />
        )}
      </main>

      <footer className="border-t border-[var(--border)] bg-[var(--bg)]">
        <div className="safe-area-x mx-auto flex h-12 max-w-[960px] flex-wrap items-center justify-between gap-2 sm:px-6">
          <span className="tech-label text-[var(--fg-secondary)]">CLIPMESH / 01</span>
          <span className="text-[13px] text-[var(--fg-secondary)]">
            Encrypted WebRTC · Local history only
          </span>
        </div>
      </footer>

      {pairingRequest && (
        <PairingApprovalModal
          request={pairingRequest}
          onAccept={handleAcceptPairing}
          onReject={handleRejectPairing}
        />
      )}

      <PairCodeModal
        open={pairModalOpen}
        initialTab={pairModalTab}
        pairPin={pairPin}
        serverState={serverState}
        onClose={() => setPairModalOpen(false)}
        onRegeneratePin={() => wsRef.current?.send("regenerate_pin")}
        onSubmitPin={handleSubmitPin}
        onReconnect={() => wsRef.current?.reconnectNow()}
      />

      <HistoryPanel
        open={historyOpen}
        items={history}
        onClose={() => setHistoryOpen(false)}
        onDelete={handleDeleteHistoryItem}
        onClearAll={handleClearHistory}
      />

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
