"use client";

import { Laptop, Monitor, Smartphone, Tablet } from "lucide-react";
import type { DeviceType } from "@/types/clipmesh";

interface DeviceIconProps {
  type: DeviceType;
  className?: string;
}

export function DeviceIcon({ type, className = "h-5 w-5" }: DeviceIconProps) {
  switch (type) {
    case "phone":
      return <Smartphone className={className} aria-hidden="true" />;
    case "tablet":
      return <Tablet className={className} aria-hidden="true" />;
    case "desktop":
      return <Monitor className={className} aria-hidden="true" />;
    default:
      return <Laptop className={className} aria-hidden="true" />;
  }
}

interface DeviceAvatarProps {
  type: DeviceType;
  color: string;
  size?: "sm" | "md" | "lg";
  onlineDot?: "online" | "paired" | "none";
}

export function DeviceAvatar({
  type,
  color,
  size = "md",
  onlineDot = "none",
}: DeviceAvatarProps) {
  const dims =
    size === "sm"
      ? "h-9 w-9 rounded-xl"
      : size === "lg"
      ? "h-14 w-14 rounded-2xl"
      : "h-11 w-11 rounded-xl";
  const iconDims =
    size === "sm" ? "h-4 w-4" : size === "lg" ? "h-7 w-7" : "h-5 w-5";

  return (
    <div className="relative shrink-0">
      <div
        className={`${dims} flex items-center justify-center text-white shadow-sm`}
        style={{ backgroundColor: color }}
      >
        <DeviceIcon type={type} className={iconDims} />
      </div>
      {onlineDot !== "none" && (
        <span
          className={`absolute -bottom-0.5 -right-0.5 h-3.5 w-3.5 rounded-full border-2 border-[var(--surface)] ${
            onlineDot === "paired" ? "bg-[var(--success)]" : "bg-[var(--accent)]"
          }`}
          aria-hidden="true"
        />
      )}
    </div>
  );
}
