from datetime import timedelta

from fastapi import Depends, Header, HTTPException
from sqlalchemy.orm import Session

from . import clock
from .db import get_db
from .models import AuthSession, Enrollment, Klass, User
from .security import IDLE_MINUTES, read_token

NOT_FOUND = HTTPException(404, "Not found")  # same answer whether a record exists or is just not yours (ST-29)


def current_user(authorization: str = Header(default=""), db: Session = Depends(get_db)) -> User:
    if not authorization.startswith("Bearer "):
        raise HTTPException(401, "Sign in to continue")
    try:
        claims = read_token(authorization[7:])
    except Exception:
        raise HTTPException(401, "Your session has expired. Sign in again.")
    sess = db.get(AuthSession, claims.get("sid", ""))
    if not sess or sess.revoked or clock.now() - clock.aware(sess.last_seen) > timedelta(minutes=IDLE_MINUTES):
        raise HTTPException(401, "Your session has expired. Sign in again.")
    sess.last_seen = clock.now(); db.commit()
    user = db.get(User, claims["sub"])
    if not user or user.deletion_requested_at:
        raise HTTPException(401, "Sign in to continue")
    return user


def role(*roles: str):
    def check(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise NOT_FOUND
        return user
    return check


teacher = role("teacher")
student = role("student")


def own_class(db: Session, class_id: str, user: User) -> Klass:
    k = db.get(Klass, class_id)
    if not k:
        raise NOT_FOUND
    if user.role == "teacher" and k.teacher_id == user.id:
        return k
    if user.role == "student" and db.query(Enrollment).filter_by(class_id=class_id, student_id=user.id).first():
        return k
    raise NOT_FOUND
