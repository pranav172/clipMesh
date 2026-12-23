import type { DeviceType, LocalDeviceProfile } from "@/types/clipmesh";

const STORAGE_KEYS = {
  profile: "clipmesh_device_profile_v1",
  trusted: "clipmesh_trusted_devices_v1",
  history: "clipmesh_history_v1",
  autoSyncClipboard: "clipmesh_auto_sync_v1",
  theme: "clipmesh_theme",
} as const;

const AVATAR_PALETTE = [
  "#2563EB",
  "#0891B2",
  "#059669",
  "#7C3AED",
  "#DB2777",
  "#D97706",
];

function createUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return "cm-" + Math.random().toString(36).slice(2, 10) + "-" + Date.now().toString(36);
}

function detectEnvironment(): { os: string; browser: string; deviceType: DeviceType } {
  if (typeof navigator === "undefined") {
    return { os: "Unknown OS", browser: "Browser", deviceType: "unknown" };
  }
  const ua = navigator.userAgent;

  let os = "Unknown OS";
  if (/Windows NT/i.test(ua)) os = "Windows";
  else if (/Android/i.test(ua)) os = "Android";
  else if (/iPhone|iPad|iPod/i.test(ua)) os = /iPad/i.test(ua) ? "iPadOS" : "iOS";
  else if (/Mac OS X/i.test(ua)) os = "macOS";
  else if (/Linux/i.test(ua)) os = "Linux";
  else if (/CrOS/i.test(ua)) os = "ChromeOS";

  let browser = "Browser";
  if (/Edg\//i.test(ua)) browser = "Edge";
  else if (/OPR\/|Opera/i.test(ua)) browser = "Opera";
  else if (/Firefox\//i.test(ua)) browser = "Firefox";
  else if (/Chrome\//i.test(ua) && !/Edg\//i.test(ua)) browser = "Chrome";
  else if (/Safari\//i.test(ua) && !/Chrome\//i.test(ua)) browser = "Safari";

  let deviceType: DeviceType = "laptop";
  if (/iPad|Tablet/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
    deviceType = "tablet";
  } else if (/Mobi|iPhone|iPod|Android/i.test(ua)) {
    deviceType = "phone";
  } else if (typeof window !== "undefined" && window.screen.width >= 1920 && !/Macintosh/i.test(ua)) {
    deviceType = "desktop";
  }

  return { os, browser, deviceType };
}

function defaultDeviceName(os: string, deviceType: DeviceType): string {
  const noun =
    deviceType === "phone"
      ? "Phone"
      : deviceType === "tablet"
      ? "Tablet"
      : deviceType === "desktop"
      ? "Desktop"
      : "Laptop";
  return `${os === "Unknown OS" ? "My" : os} ${noun}`;
}

export function loadTrustedIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.trusted);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function saveTrustedIds(ids: string[]): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.trusted, JSON.stringify(Array.from(new Set(ids)).slice(0, 50)));
  } catch {
    // Ignore storage quota issues
  }
}

export function loadOrCreateDeviceProfile(): LocalDeviceProfile {
  const env = detectEnvironment();
  if (typeof window === "undefined") {
    return {
      id: "pending-id",
      name: defaultDeviceName(env.os, env.deviceType),
      os: env.os,
      browser: env.browser,
      device_type: env.deviceType,
      avatar_color: AVATAR_PALETTE[0],
      trusted_ids: [],
    };
  }

  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.profile);
    if (raw) {
      const saved = JSON.parse(raw) as Partial<LocalDeviceProfile>;
      if (saved.id && saved.name) {
        const profile: LocalDeviceProfile = {
          id: saved.id,
          name: saved.name,
          os: env.os,
          browser: env.browser,
          device_type: env.deviceType,
          avatar_color: saved.avatar_color || AVATAR_PALETTE[0],
          trusted_ids: loadTrustedIds(),
        };
        window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
        return profile;
      }
    }
  } catch {
    // Fall through to create a fresh profile
  }

  const color = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
  const profile: LocalDeviceProfile = {
    id: createUuid(),
    name: defaultDeviceName(env.os, env.deviceType),
    os: env.os,
    browser: env.browser,
    device_type: env.deviceType,
    avatar_color: color,
    trusted_ids: loadTrustedIds(),
  };

  try {
    window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  } catch {
    // Ignore storage errors in private browsing
  }
  return profile;
}

export function saveDeviceProfile(profile: LocalDeviceProfile): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.profile, JSON.stringify(profile));
  } catch {
    // Ignore storage errors
  }
}

export function loadAutoSyncPreference(): boolean {
  if (typeof window === "undefined") return true;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEYS.autoSyncClipboard);
    if (raw === null) return true;
    return raw === "true";
  } catch {
    return true;
  }
}

export function saveAutoSyncPreference(enabled: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(STORAGE_KEYS.autoSyncClipboard, String(enabled));
  } catch {
    // Ignore
  }
}

export const HISTORY_STORAGE_KEY = STORAGE_KEYS.history;
export const THEME_STORAGE_KEY = STORAGE_KEYS.theme;
