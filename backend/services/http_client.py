"""
Unified HTTP / OpenAI Client Factory with Automatic Local & LAN Proxy Bypass (Bug #66).

On Windows with desktop proxy tools (e.g., Sparkle / Mihomo / Clash running System Proxy
and/or TUN mode), Python's `httpx` reads the system proxy via `trust_env=True` by default
without honoring Windows Registry `ProxyOverride`. As a result, requests targeting local
loopback (`127.0.0.1`, `localhost`, `::1`) or RFC1918 LAN endpoints get misrouted into the
system proxy and fail to connect.

This module centralizes URL normalization and proxy bypass decisions:
- Loopback (`127.0.0.1`, `localhost`, `::1`, `0.0.0.0`) and private/link-local LAN IPs
  (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `.local`) always
  connect directly (`trust_env=False`).
- Public internet domains (OpenAI, Gemini, external relays) preserve `trust_env=True` so
  Sparkle proxies outbound public API traffic seamlessly.
"""

from __future__ import annotations

import ipaddress
import os
from typing import Any, Optional, Type
from urllib.parse import urlparse, urlunparse

import httpx
from openai import OpenAI

_LOCAL_HOSTNAMES = {"localhost", "127.0.0.1", "::1", "0.0.0.0"}
_REQUIRED_NO_PROXY = ("127.0.0.1", "localhost", "::1")


def normalize_local_url(url: str) -> str:
    """Maps `localhost` to `127.0.0.1` to prevent Windows IPv6 / TUN Fake-IP DNS hijack."""
    if not url or not isinstance(url, str):
        return url
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").lower()
        if host != "localhost":
            return url
        netloc = "127.0.0.1"
        if parsed.port is not None:
            netloc = f"{netloc}:{parsed.port}"
        if parsed.username:
            auth = parsed.username
            if parsed.password:
                auth = f"{auth}:{parsed.password}"
            netloc = f"{auth}@{netloc}"
        return urlunparse(parsed._replace(netloc=netloc))
    except Exception:
        return url.replace("://localhost:", "://127.0.0.1:").replace("://localhost/", "://127.0.0.1/")


def is_local_or_private_host(url: str) -> bool:
    """Returns True when `url` targets loopback, link-local, `.local`, or RFC1918 LAN IP."""
    if not url or not isinstance(url, str):
        return False
    try:
        parsed = urlparse(url)
        host = (parsed.hostname or "").strip().lower().rstrip(".")
        if not host:
            return False
        if host in _LOCAL_HOSTNAMES or host.endswith(".local") or host.endswith(".localhost"):
            return True
        try:
            ip = ipaddress.ip_address(host)
            return bool(ip.is_loopback or ip.is_private or ip.is_link_local or ip.is_unspecified)
        except ValueError:
            return False
    except Exception:
        return False


def should_trust_env(url: str) -> bool:
    """Returns False (bypass system proxy) for local/LAN targets, True for public targets."""
    return not is_local_or_private_host(url)


def build_httpx_client(url: str, *, timeout: Optional[float] = 10.0, **kwargs: Any) -> httpx.Client:
    """Builds an `httpx.Client` with automatic `trust_env` selection based on target URL."""
    trust_env = should_trust_env(url)
    client_kwargs: dict[str, Any] = {"trust_env": trust_env, **kwargs}
    if timeout is not None:
        client_kwargs["timeout"] = timeout
    return httpx.Client(**client_kwargs)


def create_openai_client(
    api_key: str,
    base_url: str,
    *,
    timeout: Optional[float] = None,
    openai_cls: Type[Any] = OpenAI,
    **kwargs: Any,
) -> Any:
    """Creates an OpenAI SDK client that bypasses system proxy for loopback/LAN `base_url`."""
    safe_base_url = normalize_local_url(base_url)
    init_kwargs: dict[str, Any] = {
        "api_key": api_key or "no-key-required",
        "base_url": safe_base_url,
        **kwargs,
    }
    if not should_trust_env(safe_base_url):
        http_kwargs: dict[str, Any] = {"trust_env": False}
        if timeout is not None:
            http_kwargs["timeout"] = timeout
        init_kwargs["http_client"] = httpx.Client(**http_kwargs)
    elif timeout is not None:
        init_kwargs["timeout"] = timeout
    return openai_cls(**init_kwargs)


def ensure_local_no_proxy_env() -> str:
    """Idempotently ensures `NO_PROXY` and `no_proxy` include loopback hosts for child/third-party libs."""
    existing_raw = os.environ.get("NO_PROXY") or os.environ.get("no_proxy") or ""
    entries = [part.strip() for part in existing_raw.split(",") if part.strip()]
    seen = {e.lower() for e in entries}
    for host in _REQUIRED_NO_PROXY:
        if host.lower() not in seen:
            entries.append(host)
            seen.add(host.lower())
    merged = ",".join(entries)
    os.environ["NO_PROXY"] = merged
    os.environ["no_proxy"] = merged
    return merged
