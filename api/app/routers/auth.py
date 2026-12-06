from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, EmailStr
from sqlalchemy.orm import Session

from .. import clock
from ..db import get_db
from ..deps import current_user
from ..models import AuthSession, User
from ..security import LOCK_MINUTES, MAX_FAILURES, MIN_PASSWORD, hash_password, make_token, teacher_signup_problem, verify_password

r = APIRouter(prefix="/auth", tags=["auth"])

ROLES = [
    {"key": "student", "label": "Student", "description": "Join your class and complete reading reviews"},
    {"key": "teacher", "label": "Teacher", "description": "Create classes, assignments and review grades"},
    {"key": "other", "label": "Other", "description": "Administrators and guardian information"},
]


class Register(BaseModel):
    name: str
    email: EmailStr
    password: str


class Login(BaseModel):
    email: EmailStr
    password: str


def user_out(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "tutorial_done": u.tutorial_done,
            "extended_time": u.extended_time, "read_aloud": u.read_aloud}


def issue(db: Session, u: User) -> dict:
    sess = AuthSession(user_id=u.id, last_seen=clock.now())
    db.add(sess); db.commit()
    return {"token": make_token(u.id, u.role, sess.id), "user": user_out(u)}


@r.get("/roles")
def roles():
    return ROLES


@r.post("/teacher/register")
def register_teacher(body: Register, db: Session = Depends(get_db)):
    problem = teacher_signup_problem(body.email, body.password)
    if problem:
        raise HTTPException(422, problem)
    if db.query(User).filter_by(email=body.email.lower()).first():
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    u = User(email=body.email.lower(), name=body.name.strip(), role="teacher", password_hash=hash_password(body.password))
    db.add(u); db.commit()
    return issue(db, u)


@r.post("/student/register")
def register_student(body: Register, db: Session = Depends(get_db)):
    if len(body.password) < 8:
        raise HTTPException(422, "Use a password with at least 8 characters.")
    if db.query(User).filter_by(email=body.email.lower()).first():
        raise HTTPException(409, "An account with this email already exists. Sign in instead.")
    u = User(email=body.email.lower(), name=body.name.strip(), role="student", password_hash=hash_password(body.password))
    db.add(u); db.commit()
    return issue(db, u)


@r.post("/login")
def login(body: Login, db: Session = Depends(get_db)):
    u = db.query(User).filter_by(email=body.email.lower()).first()
    generic = HTTPException(401, "That email and password don't match.")
    if not u:
        raise generic
    if u.locked_until and clock.now() < clock.aware(u.locked_until):
        mins = int((clock.aware(u.locked_until) - clock.now()).total_seconds() // 60) + 1
        raise HTTPException(423, f"Too many attempts. Try again in {mins} minute{'s' if mins != 1 else ''}.")
    if not verify_password(body.password, u.password_hash):
        u.failed_logins += 1
        if u.failed_logins >= MAX_FAILURES:
            u.locked_until = clock.now() + timedelta(minutes=LOCK_MINUTES); u.failed_logins = 0
        db.commit()
        raise generic
    u.failed_logins = 0; u.locked_until = None; db.commit()
    if u.deletion_requested_at:  # said only after the right password, so it never reveals whether an email has an account
        raise HTTPException(403, "This account is being deleted, as approved by your teacher and parent or guardian. Ask your teacher if this is a mistake.")
    return issue(db, u)


@r.post("/logout")
def logout(user: User = Depends(current_user), db: Session = Depends(get_db)):
    db.query(AuthSession).filter_by(user_id=user.id).update({"revoked": True}); db.commit()
    return {"ok": True}


@r.get("/me")
def me(user: User = Depends(current_user)):
    return user_out(user)


class Tutorial(BaseModel):
    done: bool


@r.post("/me/tutorial")
def tutorial(body: Tutorial, user: User = Depends(current_user), db: Session = Depends(get_db)):
    user.tutorial_done = body.done; db.commit()
    return user_out(user)


@r.get("/password-rules")
def rules():
    return {"teacher_min_length": MIN_PASSWORD, "school_email_required": True, "lock_after_failures": MAX_FAILURES, "lock_minutes": LOCK_MINUTES}
