"""The owner gate on the public copy: no API call without the gate's signed cookie."""
import base64
import hashlib
import hmac
import json
import time

from app import owner_gate

SECRET = "s" * 40


def cookie(name="Owner", via="password", exp_ms=None, secret=SECRET):
    body = base64.urlsafe_b64encode(json.dumps({"name": name, "via": via, "exp": exp_ms or time.time() * 1000 + 60_000}).encode()).rstrip(b"=").decode()
    sig = base64.urlsafe_b64encode(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest()).rstrip(b"=").decode()
    return f"{body}.{sig}"


def test_reads_a_good_cookie_and_turns_away_bad_ones():
    assert owner_gate.read_session(cookie(), SECRET)["name"] == "Owner"
    assert owner_gate.read_session(cookie(secret="t" * 40), SECRET) is None
    assert owner_gate.read_session(cookie(exp_ms=1), SECRET) is None
    assert owner_gate.read_session(cookie(via="guest"), SECRET) is None
    assert owner_gate.read_session(cookie() + "x", SECRET) is None
    assert owner_gate.read_session(None, SECRET) is None
    assert owner_gate.read_session(cookie(), "") is None


def test_gate_is_off_locally(api, monkeypatch):
    monkeypatch.delenv("OWNER_GATE", raising=False)
    monkeypatch.delenv("VERCEL", raising=False)
    assert owner_gate.allowed("/api/auth/me", "GET", None)


def test_gate_on_blocks_every_api_call_but_health(api, monkeypatch):
    monkeypatch.setenv("OWNER_GATE", "on")
    monkeypatch.setenv("SESSION_SECRET", SECRET)
    assert api.c.get("/api/health").status_code == 200
    r = api.c.get("/api/auth/me")
    assert r.status_code == 401 and "owner gate" in r.json()["detail"]
    api.c.cookies.set(owner_gate.COOKIE, cookie())
    assert api.c.get("/api/auth/me").json().get("detail") != "Sign in at the owner gate first."


def test_gate_on_without_a_secret_stays_shut(api, monkeypatch):
    monkeypatch.setenv("OWNER_GATE", "on")
    monkeypatch.delenv("SESSION_SECRET", raising=False)
    api.c.cookies.set(owner_gate.COOKIE, cookie())
    assert api.c.get("/api/auth/me").status_code == 401
