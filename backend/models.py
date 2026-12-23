from __future__ import annotations

from datetime import datetime, timezone
from enum import Enum
from typing import Any, Literal, Optional
from pydantic import BaseModel, Field


class DeviceType(str, Enum):
    DESKTOP = "desktop"
    LAPTOP = "laptop"
    PHONE = "phone"
    TABLET = "tablet"
    UNKNOWN = "unknown"


class DeviceProfile(BaseModel):
    id: str = Field(..., min_length=4, max_length=64)
    name: str = Field(..., min_length=1, max_length=64)
    os: str = Field(default="Unknown OS", max_length=40)
    browser: str = Field(default="Browser", max_length=40)
    device_type: DeviceType = Field(default=DeviceType.UNKNOWN)
    avatar_color: str = Field(default="#2563EB", max_length=20)
    trusted_ids: list[str] = Field(default_factory=list)


class PublicDeviceInfo(BaseModel):
    id: str
    name: str
    os: str
    browser: str
    device_type: DeviceType
    avatar_color: str
    network_hint: Literal["nearby", "code", "trusted"] = "nearby"
    paired: bool = False
    connected_at: str


class PairingRequest(BaseModel):
    request_id: str
    from_device_id: str
    to_device_id: str
    verification_code: str
    via: Literal["nearby", "pin", "qr", "trusted"] = "nearby"
    created_at: str


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class ServerMessage(BaseModel):
    type: str
    payload: dict[str, Any] = Field(default_factory=dict)
