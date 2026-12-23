from __future__ import annotations

import asyncio
import json
import logging
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Awaitable, Callable

logger = logging.getLogger("clipmesh.redis")

PUBSUB_CHANNEL = "clipmesh:events"
DEVICE_TTL_SECONDS = 120
PIN_TTL_SECONDS = 3600


class RateLimiter:
    """Sliding-window rate limiter with optional Redis backing.

    Protects pairing endpoints (`pair_by_pin`, `pair_request`) against brute-force
    PIN guessing while keeping zero external dependencies in single-node mode.
    """

    def __init__(self, max_requests: int = 12, window_seconds: int = 60) -> None:
        self.max_requests = max_requests
        self.window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)

    def allow_local(self, key: str) -> bool:
        now = time.monotonic()
        cutoff = now - self.window_seconds
        bucket = self._hits[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self.max_requests:
            return False
        bucket.append(now)
        return True

    def reset(self) -> None:
        self._hits.clear()


class RedisCoordinator:
    """Optional Redis Pub/Sub + presence + rate-limiting adapter.

    When `REDIS_URL` is unset (or Redis is unreachable), this coordinator runs
    transparently in single-node mode so local development and small deployments
    require zero extra infrastructure.
    """

    def __init__(self, redis_url: str | None = None) -> None:
        self.redis_url = (redis_url or "").strip()
        self.instance_id = str(uuid.uuid4())
        self.client: Any = None
        self.pubsub: Any = None
        self._listener_task: asyncio.Task[None] | None = None
        self._on_remote_event: Callable[[dict[str, Any]], Awaitable[None]] | None = None
        self.enabled = False
        self.local_limiter = RateLimiter(max_requests=15, window_seconds=60)

    async def start(
        self,
        on_remote_event: Callable[[dict[str, Any]], Awaitable[None]],
    ) -> bool:
        self._on_remote_event = on_remote_event
        if not self.redis_url:
            logger.info("REDIS_URL not set; running with in-memory registry (single-node mode).")
            return False

        try:
            import redis.asyncio as aioredis  # type: ignore[import-not-found]
        except ImportError:
            logger.warning("redis package not installed; falling back to in-memory registry.")
            return False

        try:
            self.client = aioredis.from_url(
                self.redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=3,
            )
            await self.client.ping()
            self.pubsub = self.client.pubsub()
            await self.pubsub.subscribe(PUBSUB_CHANNEL)
            self._listener_task = asyncio.create_task(self._listen_loop())
            self.enabled = True
            logger.info("Connected to Redis Pub/Sub coordinator (%s).", self.instance_id[:8])
            return True
        except Exception as exc:
            logger.warning("Redis unavailable (%s); continuing in single-node mode.", exc)
            await self.stop()
            return False

    async def stop(self) -> None:
        self.enabled = False
        if self._listener_task:
            self._listener_task.cancel()
            try:
                await self._listener_task
            except asyncio.CancelledError:
                pass
            self._listener_task = None
        if self.pubsub:
            try:
                await self.pubsub.unsubscribe(PUBSUB_CHANNEL)
                await self.pubsub.close()
            except Exception:
                pass
            self.pubsub = None
        if self.client:
            try:
                await self.client.aclose()
            except Exception:
                pass
            self.client = None

    async def _listen_loop(self) -> None:
        assert self.pubsub is not None
        try:
            async for message in self.pubsub.listen():
                if not message or message.get("type") != "message":
                    continue
                raw = message.get("data")
                if not isinstance(raw, str):
                    continue
                try:
                    event = json.loads(raw)
                except json.JSONDecodeError:
                    continue
                # Ignore events originating from this exact worker instance
                if event.get("origin") == self.instance_id:
                    continue
                if self._on_remote_event:
                    await self._on_remote_event(event)
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            logger.warning("Redis listener stopped: %s", exc)

    async def publish_event(self, event_type: str, target_device_id: str | None, data: dict[str, Any]) -> None:
        if not self.enabled or not self.client:
            return
        envelope = {
            "origin": self.instance_id,
            "event_type": event_type,
            "target_device_id": target_device_id,
            "data": data,
        }
        try:
            await self.client.publish(PUBSUB_CHANNEL, json.dumps(envelope))
        except Exception as exc:
            logger.warning("Failed to publish Redis event: %s", exc)

    async def set_device_presence(self, device_id: str, pin: str, network_group: str, metadata: dict[str, Any]) -> None:
        if not self.enabled or not self.client:
            return
        try:
            pipe = self.client.pipeline()
            pipe.setex(f"clipmesh:device:{device_id}", DEVICE_TTL_SECONDS, json.dumps(metadata))
            pipe.setex(f"clipmesh:pin:{pin}", PIN_TTL_SECONDS, device_id)
            pipe.sadd(f"clipmesh:group:{network_group}", device_id)
            pipe.expire(f"clipmesh:group:{network_group}", DEVICE_TTL_SECONDS * 2)
            await pipe.execute()
        except Exception as exc:
            logger.warning("Failed to update Redis presence: %s", exc)

    async def refresh_device_ttl(self, device_id: str, network_group: str) -> None:
        if not self.enabled or not self.client:
            return
        try:
            pipe = self.client.pipeline()
            pipe.expire(f"clipmesh:device:{device_id}", DEVICE_TTL_SECONDS)
            pipe.expire(f"clipmesh:group:{network_group}", DEVICE_TTL_SECONDS * 2)
            await pipe.execute()
        except Exception:
            pass

    async def remove_device_presence(self, device_id: str, pin: str, network_group: str) -> None:
        if not self.enabled or not self.client:
            return
        try:
            pipe = self.client.pipeline()
            pipe.delete(f"clipmesh:device:{device_id}")
            pipe.delete(f"clipmesh:pin:{pin}")
            pipe.srem(f"clipmesh:group:{network_group}", device_id)
            await pipe.execute()
        except Exception:
            pass

    async def check_rate_limit(self, key: str, max_requests: int = 15, window_seconds: int = 60) -> bool:
        """Return True if the request is permitted, False if rate-limited."""
        if not self.enabled or not self.client:
            self.local_limiter.max_requests = max_requests
            self.local_limiter.window_seconds = window_seconds
            return self.local_limiter.allow_local(key)
        try:
            redis_key = f"clipmesh:rl:{key}"
            count = await self.client.incr(redis_key)
            if count == 1:
                await self.client.expire(redis_key, window_seconds)
            return int(count) <= max_requests
        except Exception:
            return self.local_limiter.allow_local(key)
