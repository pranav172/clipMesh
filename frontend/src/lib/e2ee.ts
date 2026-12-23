/**
 * Browser-native end-to-end encryption (ECDH P-256 + AES-256-GCM) for relayed
 * ClipMesh payloads so even the signaling server never reads plaintext content.
 *
 * Note: Web Crypto (`crypto.subtle`) is available on HTTPS and `localhost`.
 * On plain HTTP LAN IPs it gracefully reports unsupported rather than crashing.
 */

export interface EncryptedEnvelope {
  alg: "ECDH-P256+AES-256-GCM";
  iv: string; // base64
  ct: string; // base64
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const binary = atob(b64);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

export function isWebCryptoSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.crypto !== "undefined" &&
    typeof window.crypto.subtle !== "undefined"
  );
}

export class SessionE2EE {
  private keyPair: CryptoKeyPair | null = null;
  private publicKeyB64: string | null = null;
  private peerKeys = new Map<string, CryptoKey>();
  private peerFingerprints = new Map<string, string>();

  async ensureKeyPair(): Promise<string | null> {
    if (!isWebCryptoSupported()) return null;
    if (this.publicKeyB64) return this.publicKeyB64;

    const kp = await crypto.subtle.generateKey(
      { name: "ECDH", namedCurve: "P-256" },
      false,
      ["deriveKey"]
    );
    const spki = await crypto.subtle.exportKey("spki", kp.publicKey);
    this.keyPair = kp;
    this.publicKeyB64 = bytesToBase64(new Uint8Array(spki));
    return this.publicKeyB64;
  }

  hasPeerKey(peerId: string): boolean {
    return this.peerKeys.has(peerId);
  }

  getFingerprint(peerId: string): string | null {
    return this.peerFingerprints.get(peerId) || null;
  }

  async derivePeerSecret(peerId: string, remotePubKeyB64: string): Promise<string | null> {
    if (!isWebCryptoSupported()) return null;
    await this.ensureKeyPair();
    if (!this.keyPair || !this.publicKeyB64) return null;

    const remoteBytes = base64ToBytes(remotePubKeyB64);
    const remoteKey = await crypto.subtle.importKey(
      "spki",
      remoteBytes.buffer as ArrayBuffer,
      { name: "ECDH", namedCurve: "P-256" },
      false,
      []
    );

    const sharedKey = await crypto.subtle.deriveKey(
      { name: "ECDH", public: remoteKey },
      this.keyPair.privateKey,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
    this.peerKeys.set(peerId, sharedKey);

    // Deterministic, order-independent short fingerprint from both public keys
    const sorted = [this.publicKeyB64, remotePubKeyB64].sort().join("|");
    const hashBuf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(sorted));
    const hex = Array.from(new Uint8Array(hashBuf))
      .slice(0, 4)
      .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
      .join("");
    const fingerprint = `${hex.slice(0, 4)}-${hex.slice(4, 8)}`;
    this.peerFingerprints.set(peerId, fingerprint);
    return fingerprint;
  }

  async encryptJson(peerId: string, data: unknown): Promise<EncryptedEnvelope | null> {
    const key = this.peerKeys.get(peerId);
    if (!key || !isWebCryptoSupported()) return null;

    const iv = crypto.getRandomValues(new Uint8Array(12));
    const plaintext = new TextEncoder().encode(JSON.stringify(data));
    const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, plaintext);
    return {
      alg: "ECDH-P256+AES-256-GCM",
      iv: bytesToBase64(iv),
      ct: bytesToBase64(new Uint8Array(ciphertext)),
    };
  }

  async decryptJson<T = unknown>(peerId: string, envelope: EncryptedEnvelope): Promise<T | null> {
    const key = this.peerKeys.get(peerId);
    if (!key || !isWebCryptoSupported()) return null;
    if (envelope.alg !== "ECDH-P256+AES-256-GCM") return null;

    const iv = base64ToBytes(envelope.iv);
    const ct = base64ToBytes(envelope.ct);
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: iv.buffer as ArrayBuffer },
      key,
      ct.buffer as ArrayBuffer
    );
    return JSON.parse(new TextDecoder().decode(plaintext)) as T;
  }

  forgetPeer(peerId: string): void {
    this.peerKeys.delete(peerId);
    this.peerFingerprints.delete(peerId);
  }
}
