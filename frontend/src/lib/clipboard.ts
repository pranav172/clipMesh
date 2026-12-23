export type ClipboardPermissionStatus = "granted" | "prompt" | "denied" | "unsupported";

export async function queryClipboardReadPermission(): Promise<ClipboardPermissionStatus> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
    return "unsupported";
  }
  try {
    if (!navigator.permissions?.query) return "prompt";
    const status = await navigator.permissions.query({
      name: "clipboard-read" as PermissionName,
    });
    return status.state as ClipboardPermissionStatus;
  } catch {
    return "prompt";
  }
}

export async function readClipboardTextSafely(): Promise<{
  ok: boolean;
  text: string;
  error?: string;
}> {
  if (typeof navigator === "undefined" || !navigator.clipboard?.readText) {
    return {
      ok: false,
      text: "",
      error: "Clipboard read requires HTTPS or localhost. Press Ctrl+V to paste instead.",
    };
  }
  try {
    const text = await navigator.clipboard.readText();
    return { ok: true, text };
  } catch {
    return {
      ok: false,
      text: "",
      error: "Browser blocked clipboard access. Allow permission or press Ctrl+V directly.",
    };
  }
}

export async function writeClipboardTextSafely(text: string): Promise<boolean> {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for non-HTTPS LAN access or unfocused tabs
    }
  }
  try {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.top = "-9999px";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}
