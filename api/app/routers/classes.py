import secrets

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import clock
from ..db import get_db
from ..deps import NOT_FOUND, current_user, own_class, student, teacher
from ..models import Assignment, Enrollment, Klass, User

r = APIRouter(tags=["classes"])
ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"  # no 0/O or 1/I mix-ups
JOIN_ERROR = "That code didn't work. Check the six characters with your teacher and try again."


def new_code(db: Session) -> str:
    while True:
        c = "".join(secrets.choice(ALPHABET) for _ in range(6))
        if not db.query(Klass).filter_by(join_code=c).first():
            return c


def next_due(db: Session, k: Klass):
    now = clock.now()
    a = (db.query(Assignment).filter(Assignment.class_id == k.id, Assignment.published.is_(True), Assignment.due_at.isnot(None))
         .order_by(Assignment.due_at).all())
    a = [x for x in a if clock.aware(x.due_at) >= now]
    return {"id": a[0].id, "title": a[0].title, "due_at": a[0].due_at} if a else None


def card(db: Session, k: Klass) -> dict:
    return {"id": k.id, "name": k.name, "subject": k.subject, "schedule": k.schedule, "join_code": k.join_code, "archived": k.archived,
            "student_count": len(k.enrollments), "next_due": next_due(db, k)}


class NewClass(BaseModel):
    name: str
    subject: str = "English"
    schedule: str = ""


class EditClass(BaseModel):
    name: str | None = None
    subject: str | None = None
    schedule: str | None = None
    archived: bool | None = None


@r.get("/classes")
def list_classes(archived: bool = False, user: User = Depends(current_user), db: Session = Depends(get_db)):
    if user.role == "teacher":
        ks = db.query(Klass).filter_by(teacher_id=user.id, archived=archived).order_by(Klass.created_at).all()
    elif user.role == "student":
        ks = [e.klass for e in db.query(Enrollment).filter_by(student_id=user.id).all() if not e.klass.archived]
    else:
        ks = []
    return [card(db, k) for k in ks]


@r.post("/classes")
def create_class(body: NewClass, user: User = Depends(teacher), db: Session = Depends(get_db)):
    if not body.name.strip():
        raise HTTPException(422, "Give the class a name.")
    k = Klass(teacher_id=user.id, name=body.name.strip(), subject=body.subject, schedule=body.schedule, join_code=new_code(db))
    db.add(k); db.commit()
    return card(db, k)


@r.get("/classes/{class_id}")
def get_class(class_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    out = card(db, k)
    if user.role != "teacher":
        out.pop("join_code")
    return out


@r.patch("/classes/{class_id}")
def edit_class(class_id: str, body: EditClass, user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    for f, v in body.model_dump(exclude_none=True).items():
        setattr(k, f, v)
    db.commit()
    return card(db, k)


@r.post("/classes/{class_id}/code")
def regenerate(class_id: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    k.join_code = new_code(db); db.commit()
    return {"join_code": k.join_code}


@r.get("/classes/{class_id}/roster")
def roster(class_id: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    return [{"id": e.student.id, "name": e.student.name, "email": e.student.email, "joined_at": e.joined_at,
             "extended_time": e.student.extended_time, "read_aloud": e.student.read_aloud, "ai_opt_out": e.student.ai_opt_out}
            for e in sorted(k.enrollments, key=lambda e: e.student.name)]


class Accommodations(BaseModel):
    extended_time: float | None = None
    read_aloud: bool | None = None
    ai_opt_out: bool | None = None


@r.patch("/classes/{class_id}/roster/{student_id}")
def accommodations(class_id: str, student_id: str, body: Accommodations, user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    e = db.query(Enrollment).filter_by(class_id=k.id, student_id=student_id).first()
    if not e:
        raise NOT_FOUND
    for f, v in body.model_dump(exclude_none=True).items():
        setattr(e.student, f, v)
    db.commit()
    return {"ok": True}


@r.delete("/classes/{class_id}/roster/{student_id}")
def remove_student(class_id: str, student_id: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    k = own_class(db, class_id, user)
    db.query(Enrollment).filter_by(class_id=k.id, student_id=student_id).delete(); db.commit()
    return {"ok": True}


class Join(BaseModel):
    code: str


@r.get("/join/help")
def join_help():
    return {"instructions": "Ask your teacher for your class's six-character code, or scan the QR code they show on the board. Codes use capital letters and numbers."}


@r.post("/join")
def join(body: Join, user: User = Depends(student), db: Session = Depends(get_db)):
    code = body.code.strip().upper()
    k = db.query(Klass).filter_by(join_code=code, archived=False).first() if len(code) == 6 else None
    if not k:
        raise HTTPException(400, JOIN_ERROR)
    if not db.query(Enrollment).filter_by(class_id=k.id, student_id=user.id).first():
        db.add(Enrollment(class_id=k.id, student_id=user.id)); db.commit()
    teacher_name = db.get(User, k.teacher_id).name
    return {"class_id": k.id, "name": k.name, "teacher": teacher_name}
