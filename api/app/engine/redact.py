"""Remove student names and emails before anything is sent to the model provider (US-35, ST-30)."""
import re

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")
PHONE = re.compile(r"(\+?\d[\d\s().-]{7,}\d)")


def redact(text: str, names: list[str] | None = None, emails: list[str] | None = None) -> str:
    out = EMAIL.sub("[email]", text)
    out = PHONE.sub("[phone]", out)
    for e in emails or []:
        if e:
            out = re.sub(re.escape(e), "[email]", out, flags=re.I)
    parts = set()
    for n in names or []:
        for p in [n] + n.split():
            p = p.strip(".,")
            if len(p) >= 2:
                parts.add(p)
    for p in sorted(parts, key=len, reverse=True):
        out = re.sub(r"\b" + re.escape(p) + r"\b", "[student]", out, flags=re.I)
    return out
