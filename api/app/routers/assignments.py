import io
import re
from datetime import datetime

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy.orm import Session

from .. import clock
from ..config import get_settings
from ..db import get_db
from ..deps import NOT_FOUND, current_user, own_class, teacher
from ..engine.verbs import LEVELS, check_outcome, default_descriptors, guide_for
from ..models import (Assignment, AuditLog, Checkpoint, Descriptor, Extension, Klass, Outcome, Passage, ReviewSession, RubricTemplate,
                      StudyTerm, User)

r = APIRouter(tags=["assignments"])
TEXT_TYPES = ["short story", "novel", "book", "chapter", "poem", "article", "speech", "primary source"]
LENGTHS = ["short-term", "long-term"]
MAX_TEXT_CHARS = 3_000_000  # about 500,000 words: any single book


def _wrap_width(blocks: list[list[str]]) -> int | None:
    """The column a hard-wrapped text (e.g. a Project Gutenberg file) was wrapped at, or None when lines end where the author ended them.
    A wrapped text has many lines that fill almost the whole width; verse, plays and lists don't."""
    lens = sorted(len(l) for b in blocks if len(b) > 1 for l in b[:-1])
    if len(lens) < 8:
        return None
    width = lens[int(len(lens) * 0.95)]
    near = sum(1 for n in lens if n >= width * 0.85)
    return width if 50 <= width <= 100 and near >= len(lens) * 0.4 else None


def _unwrap(lines: list[str], width: int | None) -> str:
    """Joins lines that were only broken to fit the wrap width; keeps every line break the author made (verse, speeches, lists)."""
    out = lines[0]
    for prev, line in zip(lines, lines[1:]):
        first = line.split(" ", 1)[0]
        soft = width is not None and len(prev) + 1 + len(first) > width - 2
        out += (" " if soft else "\n") + line
    return out


def split_passages(text: str, limit: int = 1100) -> list[str]:
    """Numbered passages that keep the original's layout: one per paragraph or stanza, with line breaks kept inside it.
    Short lines such as headings, "Enter Chorus." or a speaker's name stay attached to the block after them."""
    raw = [b for b in re.split(r"\n[ \t]*\n", text.replace("\r\n", "\n").replace("\r", "\n")) if b.strip()]
    blocks = [[re.sub(r"[ \t]+", " ", l).strip() for l in b.split("\n") if l.strip()] for b in raw]
    width = _wrap_width(blocks)
    paras = [_unwrap(b, width) for b in blocks]
    if len(paras) <= 1 and "\n" not in (paras[0] if paras else ""):
        paras = [s.strip() for s in re.split(r"(?<=[.!?])\s+(?=[A-Z“\"])", text) if s.strip()]
    out: list[str] = []
    carry = ""
    for p in paras:
        if carry:
            p, carry = carry + "\n\n" + p, ""
        if len(p) < 60 and "\n" not in p:   # a heading or stage direction: keep it with what follows
            carry = p
            continue
        out.extend(_cut(p, limit))
    if carry:
        if out:
            out[-1] += "\n\n" + carry
        else:
            out.append(carry)
    return out


def _cut(p: str, limit: int) -> list[str]:
    """Splits a block that is too long for one passage at line breaks, or at sentence ends for one long line, never mid-sentence."""
    if len(p) <= limit * 2:
        return [p]
    pieces = p.split("\n") if "\n" in p else re.split(r"(?<=[.!?])\s+", p)
    sep = "\n" if "\n" in p else " "
    out, cur = [], ""
    for piece in pieces:
        if cur and len(cur) + len(piece) > limit:
            out.append(cur); cur = piece
        else:
            cur = f"{cur}{sep}{piece}" if cur else piece
    if cur:
        out.append(cur)
    return out


def pdf_text(data: bytes) -> str:
    from pypdf import PdfReader
    reader = PdfReader(io.BytesIO(data))
    return "\n\n".join((p.extract_text() or "") for p in reader.pages)


def owned_assignment(db: Session, aid: str, user: User) -> Assignment:
    a = db.get(Assignment, aid)
    if not a:
        raise NOT_FOUND
    own_class(db, a.class_id, user)
    return a


def detail(a: Assignment, for_teacher: bool) -> dict:
    d = {"id": a.id, "class_id": a.class_id, "title": a.title, "author": a.author, "text_type": a.text_type, "length_label": a.length_label,
         "mode": a.mode, "time_limit_min": a.time_limit_min, "attempts_allowed": a.attempts_allowed, "release_at": a.release_at, "due_at": a.due_at,
         "published": a.published, "passage_count": len(a.passages),
         "terms": [{"term": t.term, "definition": t.definition} for t in a.terms],
         "checkpoints": [{"id": c.id, "prompt": c.prompt, "required": c.required} for c in a.checkpoints]}
    if for_teacher:
        d["outcomes"] = [{"id": o.id, "group_id": o.group_id, "version": o.version, "text": o.text, "level": o.level, "weight": o.weight,
                          "descriptors": {str(x.level): x.text for x in o.descriptors}} for o in a.outcomes if not o.retired]
    return d


def docx_text(data: bytes) -> str:
    """Paragraph text from a Word file (word/document.xml), without extra libraries."""
    import zipfile
    from xml.etree import ElementTree
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        root = ElementTree.fromstring(z.read("word/document.xml"))
    paras = ["".join(t.text or "" for t in p.iter(f"{ns}t")) for p in root.iter(f"{ns}p")]
    return "\n\n".join(x for x in paras if x.strip())


def file_text(name: str, data: bytes) -> str:
    low = name.lower()
    try:
        if low.endswith(".pdf"):
            return pdf_text(data)
        if low.endswith(".docx"):
            return docx_text(data)
    except Exception:
        raise HTTPException(422, "We couldn't open that file. Save it as a PDF, Word or text file, or paste the text instead.")
    return data.decode("utf-8", "ignore")


def make_assignment(db: Session, class_id: str, title: str, author: str, text_type: str, length_label: str, body: str) -> Assignment:
    if not title.strip():
        raise HTTPException(422, "Give the assignment a title.")
    if len(body.strip()) < 40:
        raise HTTPException(422, "The reading is too short. Paste at least a few sentences, upload a file, or pick a book from the library.")
    if len(body) > MAX_TEXT_CHARS:
        raise HTTPException(413, "That reading is longer than Bookwyrm can take in one assignment. Pick one chapter or part of it.")
    if text_type not in TEXT_TYPES or length_label not in LENGTHS:
        raise HTTPException(422, "Choose a text type and a length.")
    a = Assignment(class_id=class_id, title=title.strip(), author=author.strip(), text_type=text_type, length_label=length_label)
    db.add(a); db.flush()
    for i, p in enumerate(split_passages(body)):
        db.add(Passage(assignment_id=a.id, idx=i, text=p))
    db.commit(); db.refresh(a)
    return a


@r.post("/classes/{class_id}/assignments")
async def create_assignment(class_id: str, title: str = Form(...), author: str = Form(""), text_type: str = Form("short story"),
                            length_label: str = Form("short-term"), text: str = Form(""), file: UploadFile | None = File(None),
                            user: User = Depends(teacher), db: Session = Depends(get_db)):
    """Create from an uploaded file (PDF, Word or .txt) or a short pasted text. Long pasted texts use /assignments/text."""
    own_class(db, class_id, user)
    limit = get_settings().max_upload_mb
    if file is not None and file.filename:
        data = await file.read()
        if len(data) > limit * 1024 * 1024:
            raise HTTPException(413, f"That file is larger than the {int(limit)} MB limit. Upload a smaller file or paste the text.")
        body = file_text(file.filename, data)
        if len(body.strip()) < 40:
            raise HTTPException(422, "We couldn't find any text in that file. It may be a scan. Upload a text-based PDF or Word file, or paste the text instead.")
    else:
        body = text
    return detail(make_assignment(db, class_id, title, author, text_type, length_label, body), True)


class TextAssignmentIn(BaseModel):
    title: str
    author: str = ""
    text_type: str = "short story"
    length_label: str = "short-term"
    text: str


@r.post("/classes/{class_id}/assignments/text")
def create_from_text(class_id: str, body: TextAssignmentIn, user: User = Depends(teacher), db: Session = Depends(get_db)):
    """Create from pasted text or a library book. JSON, so long readings aren't cut off by form-field size limits."""
    own_class(db, class_id, user)
    return detail(make_assignment(db, class_id, body.title, body.author, body.text_type, body.length_label, body.text), True)


@r.get("/classes/{class_id}/assignments")
def list_assignments(class_id: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    own_class(db, class_id, user)
    q = db.query(Assignment).filter_by(class_id=class_id).order_by(Assignment.created_at.desc()).all()
    if user.role == "student":
        now = clock.now()
        q = [a for a in q if a.published and (not a.release_at or clock.aware(a.release_at) <= now)]
        out = []
        for a in q:
            ext = db.query(Extension).filter_by(assignment_id=a.id, student_id=user.id).first()
            last = db.query(ReviewSession).filter_by(assignment_id=a.id, student_id=user.id).order_by(ReviewSession.created_at.desc()).first()
            out.append(dict(detail(a, False), due_at=ext.due_at if ext else a.due_at, status=last.status if last else "not_started", session_id=last.id if last else None))
        return out
    return [detail(a, True) for a in q]


@r.get("/assignments/{aid}")
def get_assignment(aid: str, user: User = Depends(current_user), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    if user.role == "student" and not a.published:
        raise NOT_FOUND
    return detail(a, user.role == "teacher")


class Settings(BaseModel):
    title: str | None = None
    mode: str | None = None
    time_limit_min: int | None = None
    attempts_allowed: int | None = None
    release_at: datetime | None = None
    due_at: datetime | None = None
    text_type: str | None = None
    length_label: str | None = None


@r.put("/assignments/{aid}/settings")
def settings(aid: str, body: Settings, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    data = body.model_dump(exclude_none=True)
    if "mode" in data:
        if data["mode"] not in ("formative", "summative"):
            raise HTTPException(422, "Mode must be formative or summative.")
        if "attempts_allowed" not in data:
            data["attempts_allowed"] = 1 if data["mode"] == "summative" else 0
    for f, v in data.items():
        setattr(a, f, v)
    db.commit()
    return detail(a, True)


class OutcomeIn(BaseModel):
    id: int | None = None
    text: str
    level: str | None = None
    weight: float = 1.0


@r.post("/outcomes/check")
def outcome_check(body: OutcomeIn):
    return check_outcome(body.text, body.level or "Understand")


@r.put("/assignments/{aid}/outcomes")
def save_outcomes(aid: str, body: list[OutcomeIn], user: User = Depends(teacher), db: Session = Depends(get_db)):
    """Replace the outcome list. 1 to 6 outcomes, each with a Bloom level. Edits after students have results create a new version (ST-09)."""
    a = owned_assignment(db, aid, user)
    st = get_settings()
    if not st.min_outcomes <= len(body) <= st.max_outcomes:
        raise HTTPException(422, f"An assignment needs {st.min_outcomes} to {st.max_outcomes} outcomes.")
    for o in body:
        if not o.text.strip():
            raise HTTPException(422, "Every outcome needs text.")
        if o.level not in LEVELS:
            raise HTTPException(422, f"Choose a level for \"{o.text[:40]}\" (Remember, Understand, Apply, Analyze, Evaluate, or Create).")
    has_results = db.query(ReviewSession).filter(ReviewSession.assignment_id == a.id, ReviewSession.status.in_(["scored", "approved"])).first() is not None
    current = {o.id: o for o in a.outcomes if not o.retired}
    keep = set()
    for i, o in enumerate(body):
        old = current.get(o.id) if o.id else None
        if old and (old.text != o.text.strip() or old.level != o.level) and has_results:
            old.retired = True
            new = Outcome(assignment_id=a.id, idx=i, text=o.text.strip(), level=o.level, weight=o.weight, group_id=old.group_id, version=old.version + 1)
            db.add(new); db.flush()
            for d in old.descriptors:
                db.add(Descriptor(outcome_id=new.id, level=d.level, text=d.text))
            db.add(AuditLog(actor_id=user.id, action="outcome_new_version", entity=f"outcome:{old.group_id}", before={"version": old.version, "text": old.text}, after={"version": new.version, "text": new.text}))
        elif old:
            old.text, old.level, old.weight, old.idx = o.text.strip(), o.level, o.weight, i
            keep.add(old.id)
        else:
            new = Outcome(assignment_id=a.id, idx=i, text=o.text.strip(), level=o.level, weight=o.weight)
            db.add(new); db.flush()
            for lvl, txt in default_descriptors(new.text).items():
                db.add(Descriptor(outcome_id=new.id, level=lvl, text=txt))
    for oid, o in current.items():
        if oid not in keep and not o.retired and oid not in [x.id for x in body if x.id]:
            if has_results:
                o.retired = True
            else:
                db.delete(o)
    db.commit(); db.refresh(a)
    return detail(a, True)


class RubricCell(BaseModel):
    outcome_id: int
    level: int
    text: str


@r.put("/assignments/{aid}/rubric")
def save_rubric(aid: str, cells: list[RubricCell], user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    ids = {o.id for o in a.outcomes}
    for c in cells:
        if c.outcome_id not in ids or c.level not in (1, 2, 3, 4):
            raise HTTPException(422, "Unknown rubric cell.")
        d = db.query(Descriptor).filter_by(outcome_id=c.outcome_id, level=c.level).first()
        if d:
            d.text = c.text.strip()
        else:
            db.add(Descriptor(outcome_id=c.outcome_id, level=c.level, text=c.text.strip()))
    db.commit(); db.refresh(a)
    return detail(a, True)


class ReaderSetup(BaseModel):
    terms: list[dict] = []
    checkpoints: list[dict] = []


@r.put("/assignments/{aid}/reader")
def reader_setup(aid: str, body: ReaderSetup, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    db.query(StudyTerm).filter_by(assignment_id=a.id).delete()
    db.query(Checkpoint).filter_by(assignment_id=a.id).delete()
    for t in body.terms:
        db.add(StudyTerm(assignment_id=a.id, term=t["term"], definition=t.get("definition", "")))
    for i, c in enumerate(body.checkpoints):
        db.add(Checkpoint(assignment_id=a.id, idx=i, prompt=c["prompt"], required=bool(c.get("required"))))
    db.commit(); db.refresh(a)
    return detail(a, True)


@r.post("/assignments/{aid}/publish")
def publish(aid: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    outs = [o for o in a.outcomes if not o.retired]
    if not outs:
        raise HTTPException(422, "Add at least one learning outcome before publishing.")
    missing = [o.text for o in outs if not any(d.level == 3 and d.text.strip() for d in o.descriptors)]
    if missing:
        raise HTTPException(422, {"message": "Every criterion needs a Proficient descriptor before you can publish.", "missing": missing})
    a.published = True
    if a.mode == "summative" and a.attempts_allowed == 0:
        a.attempts_allowed = 1
    db.commit()
    return detail(a, True)


class TemplateIn(BaseModel):
    name: str


@r.post("/assignments/{aid}/template")
def save_template(aid: str, body: TemplateIn, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    data = [{"text": o.text, "level": o.level, "weight": o.weight, "descriptors": {str(d.level): d.text for d in o.descriptors}} for o in a.outcomes if not o.retired]
    t = RubricTemplate(teacher_id=user.id, name=body.name.strip() or a.title, data=data)
    db.add(t); db.commit()
    return {"id": t.id, "name": t.name}


@r.get("/templates")
def templates(user: User = Depends(teacher), db: Session = Depends(get_db)):
    return [{"id": t.id, "name": t.name, "outcomes": len(t.data)} for t in db.query(RubricTemplate).filter_by(teacher_id=user.id).all()]


@r.post("/assignments/{aid}/apply-template/{tid}")
def apply_template(aid: str, tid: int, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    t = db.get(RubricTemplate, tid)
    if not t or t.teacher_id != user.id:
        raise NOT_FOUND
    for o in list(a.outcomes):
        db.delete(o)
    db.flush()
    for i, item in enumerate(t.data):
        o = Outcome(assignment_id=a.id, idx=i, text=item["text"], level=item["level"], weight=item.get("weight", 1.0))
        db.add(o); db.flush()
        for lvl, txt in item["descriptors"].items():
            db.add(Descriptor(outcome_id=o.id, level=int(lvl), text=txt))
    db.commit(); db.refresh(a)
    return detail(a, True)


@r.get("/assignments/{aid}/search")
def search(aid: str, q: str, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    return [{"idx": p.idx, "text": p.text} for p in a.passages if q.lower() in p.text.lower()]


class ExtensionIn(BaseModel):
    student_id: str
    due_at: datetime


@r.post("/assignments/{aid}/extensions")
def extension(aid: str, body: ExtensionIn, user: User = Depends(teacher), db: Session = Depends(get_db)):
    a = owned_assignment(db, aid, user)
    db.query(Extension).filter_by(assignment_id=a.id, student_id=body.student_id).delete()
    db.add(Extension(assignment_id=a.id, student_id=body.student_id, due_at=body.due_at)); db.commit()
    return {"ok": True}


@r.get("/guides/{text_type}")
def guide(text_type: str):
    return guide_for(text_type)


@r.get("/meta")
def meta():
    return {"text_types": TEXT_TYPES, "lengths": LENGTHS, "levels": LEVELS}
