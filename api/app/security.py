"""Passwords, tokens, and the account-security rules from US-02 / ST-02."""
import re
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt

from .config import get_settings

PERSONAL_DOMAINS = {"gmail.com", "yahoo.com", "hotmail.com", "outlook.com", "aol.com", "icloud.com", "live.com", "msn.com", "proton.me", "protonmail.com", "gmx.com", "mail.com"}
MIN_PASSWORD = 12
MAX_FAILURES = 5
LOCK_MINUTES = 15
IDLE_MINUTES = 30


def is_school_email(email: str) -> bool:
    domain = email.rsplit("@", 1)[-1].lower()
    if domain in PERSONAL_DOMAINS:
        return False
    return bool(re.search(r"(\.edu|\.k12\.[a-z]{2}\.us|\.school|\.sch\.[a-z]+|\.org|\.gov|\.net|\.us)$", domain)) or "school" in domain or "k12" in domain


def teacher_signup_problem(email: str, password: str) -> str | None:
    if not is_school_email(email):
        return "Use your school email address. Personal addresses like Gmail or Outlook can't register as teachers."
    if len(password) < MIN_PASSWORD:
        return f"Use a password with at least {MIN_PASSWORD} characters."
    return None


def hash_password(pw: str) -> str:
    return bcrypt.hashpw(pw.encode(), bcrypt.gensalt(rounds=12)).decode()  # bcrypt salts every hash


def verify_password(pw: str, hashed: str | None) -> bool:
    return bool(hashed) and bcrypt.checkpw(pw.encode(), hashed.encode())


def make_token(user_id: str, role: str, sid: str, now: datetime | None = None) -> str:
    s = get_settings(); now = now or datetime.now(timezone.utc)
    return jwt.encode({"sub": user_id, "role": role, "sid": sid, "iat": int(now.timestamp()), "exp": int((now + timedelta(minutes=s.jwt_minutes)).timestamp()),
                       "last": int(now.timestamp())}, s.jwt_secret, algorithm="HS256")


def read_token(token: str) -> dict:
    return jwt.decode(token, get_settings().jwt_secret, algorithms=["HS256"])
