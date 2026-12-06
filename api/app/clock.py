"""One clock for the whole app, so tests (and the staging clock in ST-02/08/30) can move time."""
from datetime import datetime, timedelta, timezone

_offset = timedelta(0)


def now() -> datetime:
    return datetime.now(timezone.utc) + _offset


def advance(**kw):
    global _offset
    _offset += timedelta(**kw)


def reset():
    global _offset
    _offset = timedelta(0)


def aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    return dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
