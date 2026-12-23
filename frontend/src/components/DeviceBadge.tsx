"use client";

import { Laptop, Monitor, Smartphone, Tablet } from "lucide-react";
import type { DeviceType } from "@/types/clipmesh";

interface DeviceIconProps {
  type: DeviceType;
  className?: string;
}

export function DeviceIcon({ type, className = "h-4 w-4" }: DeviceIconProps) {
  switch (type) {
    case "phone":
      return <Smartphone className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "tablet":
      return <Tablet className={className} strokeWidth={1.5} aria-hidden="true" />;
    case "desktop":
      return <Monitor className={className} strokeWidth={1.5} aria-hidden="true" />;
    default:
      return <Laptop className={className} strokeWidth={1.5} aria-hidden="true" />;
  }
}

interface DeviceAvatarProps {
  type: DeviceType;
  size?: "sm" | "md";
  status?: "online" | "paired" | "self" | "none";
}

export function DeviceAvatar({
  type,
  size = "sm",
  status = "none",
}: DeviceAvatarProps) {
  const dims = size === "md" ? "h-9 w-9" : "h-8 w-8";
  const iconDims = size === "md" ? "h-4 w-4" : "h-[15px] w-[15px]";

  const toneClass =
    status === "paired"
      ? "border-[var(--online)] bg-[var(--online-soft)] text-[var(--online)]"
      : status === "self"
      ? "border-[var(--fg)] bg-[var(--fg)] text-[var(--bg)]"
      : "border-[var(--border)] bg-[var(--surface-muted)] text-[var(--fg)]";

  return (
    <div className="relative shrink-0">
      <div
        className={`${dims} ${toneClass} flex items-center justify-center rounded-[4px] border`}
      >
        <DeviceIcon type={type} className={iconDims} />
      </div>
      {(status === "online" || status === "paired") && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-[1px] border border-[var(--surface)] ${
            status === "paired" ? "bg-[var(--online)]" : "bg-[var(--accent)]"
          }`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
