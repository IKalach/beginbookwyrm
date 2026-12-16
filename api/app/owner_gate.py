"""The owner gate for the public copy of Bookwyrm.

The web app's gate page signs the owner in (GitHub or a password) and sets a signed cookie.
Every /api request must carry that cookie, because the API calls a paid AI model and the
public routing sends /api straight here, past the web app. The cookie format matches
web/lib/owner-gate.ts: base64url(JSON {name, via, exp}) + "." + base64url(HMAC-SHA256).

The gate is on when OWNER_GATE is set to on, or on any Vercel deployment. Locally and in
tests it is off, so nothing changes there. With the gate on and no SESSION_SECRET it stays shut.
"""
import base64
import hashlib
import hmac
import json
import os
import time

COOKIE = "bookwyrm_owner"
OPEN_PATHS = {"/api/health"}


def gate_on() -> bool:
    return os.environ.get("OWNER_GATE", "").strip().lower() in {"1", "on", "true"} or os.environ.get("VERCEL") == "1"


def _secret() -> str:
    s = os.environ.get("SESSION_SECRET", "").strip()
    return s if len(s) >= 32 else ""


def _b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()


def read_session(cookie: str | None, secret: str | None = None, now_ms: float | None = None) -> dict | None:
    """The signed-in owner, or None for a missing, edited, expired or badly formed cookie."""
    secret = _secret() if secret is None else secret
    if not cookie or not secret:
        return None
    parts = cookie.split(".")
    if len(parts) != 2 or not all(parts):
        return None
    body, sig = parts
    expected = _b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
    if not hmac.compare_digest(sig, expected):
        return None
    try:
        u = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
    except ValueError:
        return None
    now_ms = time.time() * 1000 if now_ms is None else now_ms
    if not isinstance(u, dict) or not isinstance(u.get("name"), str) or not isinstance(u.get("exp"), (int, float)) or u["exp"] <= now_ms:
        return None
    if u.get("via") not in {"github", "password"}:
        return None
    return u


def allowed(path: str, method: str, cookie: str | None) -> bool:
    if not gate_on() or method == "OPTIONS" or path in OPEN_PATHS:
        return True
    return read_session(cookie) is not None
