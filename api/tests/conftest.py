import os
import tempfile

_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False).name
os.environ.update(DATABASE_URL=f"sqlite:///{_db}", AI_PROVIDER="mock", ALLOW_TEST_CLOCK="true", SEED_DEMO="false", JWT_SECRET="test-secret-0123456789abcdef0123456789")

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app import clock  # noqa: E402
from app.db import Base, engine  # noqa: E402
from app.engine import providers  # noqa: E402
from app.main import app  # noqa: E402

PASSAGE = """TRUE!—nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad? The disease had sharpened my senses. How, then, am I mad? Hearken! and observe how healthily—how calmly I can tell you the whole story.

It took me an hour to place my whole head within the opening so far that I could see him as he lay upon his bed. I moved it slowly—very, very slowly, so that I might not disturb the old man's sleep. Ha! would a madman have been so wise as this?

It grew louder—louder—louder! And still the men chatted pleasantly, and smiled. "Villains!" I shrieked, "dissemble no more! I admit the deed!—tear up the planks!—here, here!—it is the beating of his hideous heart!\""""


@pytest.fixture(autouse=True)
def fresh_db():
    clock.reset(); providers.set_provider(None)
    Base.metadata.drop_all(engine); Base.metadata.create_all(engine)
    yield
    clock.reset()


class Api:
    def __init__(self):
        self.c = TestClient(app)
        self.n = 0

    def call(self, method, path, token=None, **kw):
        h = {"Authorization": f"Bearer {token}"} if token else {}
        return self.c.request(method, "/api" + path, headers=h, **kw)

    def teacher(self, name="Ms. Smith"):
        self.n += 1
        r = self.call("POST", "/auth/teacher/register", json={"name": name, "email": f"t{self.n}@westbrook.k12.fl.us", "password": "correct-horse-1"})
        assert r.status_code == 200, r.text
        return r.json()["token"], r.json()["user"]

    def student(self, name="Ana Rivera"):
        self.n += 1
        email = f"s{self.n}@westbrook.k12.fl.us"
        r = self.call("POST", "/auth/student/register", json={"name": name, "email": email, "password": "student-pass-1"})
        assert r.status_code == 200, r.text
        return r.json()["token"], dict(r.json()["user"], email=email)

    def klass(self, tok, name="English 10, Period 2"):
        return self.call("POST", "/classes", tok, json={"name": name, "subject": "English", "schedule": "Mon and Wed, 9:00 AM"}).json()

    def assignment(self, tok, class_id, mode="summative", outcomes=None, checkpoints=True, publish=True, minutes=10):
        a = self.call("POST", f"/classes/{class_id}/assignments", tok, data={"title": "The Tell-Tale Heart", "author": "Edgar Allan Poe",
                      "text_type": "short story", "length_label": "short-term", "text": PASSAGE}).json()
        outcomes = outcomes or [{"text": "Students will explain how the narrator's claims of sanity are undercut by his actions.", "level": "Understand", "weight": 0.3},
                                {"text": "Students will analyze how Poe uses repetition and pacing to build suspense.", "level": "Analyze", "weight": 0.4},
                                {"text": "Students will evaluate whether the narrator is reliable.", "level": "Evaluate", "weight": 0.3}]
        self.call("PUT", f"/assignments/{a['id']}/outcomes", tok, json=outcomes)
        if checkpoints:
            self.call("PUT", f"/assignments/{a['id']}/reader", tok, json={"terms": [{"term": "pacing", "definition": "speed of events"}],
                      "checkpoints": [{"prompt": "Who tells the story?", "required": True}, {"prompt": "Find where the pace speeds up.", "required": True},
                                      {"prompt": "What sound haunts him?", "required": False}]})
        self.call("PUT", f"/assignments/{a['id']}/settings", tok, json={"mode": mode, "time_limit_min": minutes})
        if publish:
            r = self.call("POST", f"/assignments/{a['id']}/publish", tok)
            assert r.status_code == 200, r.text
        return self.call("GET", f"/assignments/{a['id']}", tok).json()

    def join(self, stok, code):
        return self.call("POST", "/join", stok, json={"code": code})

    def read_all(self, stok, aid):
        rd = self.call("GET", f"/reader/{aid}", stok).json()
        for c in rd["checkpoints"]:
            if c["required"]:
                self.call("POST", f"/reader/{aid}/checkpoints/{c['id']}", stok, json={"done": True})

    def run_review(self, stok, aid, answers=None):
        s = self.call("POST", f"/reviews/{aid}/ready", stok).json()
        self.call("POST", f"/reviews/session/{s['id']}/start", stok)
        answers = answers or ANSWERS
        for t in answers:
            self.call("POST", f"/reviews/session/{s['id']}/turn", stok, json={"text": t})
        return s["id"]


ANSWERS = [
    "When he spends a whole hour putting his head into the old man's room really slowly, he calls it wise but it is obsessive and shows he is not calm.",
    "The sentences get short and repeat, like slowly, very, very slowly, so the reader waits with him and the suspense builds as the pacing slows down.",
    "The heartbeat grows louder louder louder and the repetition speeds up the pacing until he breaks and confesses to the officers.",
    "He keeps insisting he is calm and not mad, but his actions and his panic at the end show he is not a reliable narrator we can trust.",
    "His claims of sanity are undercut because a sane person would not plan for a week or hear a heart beating under the floor.",
    "Poe uses repetition of louder and pacing with dashes to build suspense and make us feel the narrator's panic and guilt.",
]


@pytest.fixture
def api():
    return Api()


def setup_class_with_student(api, **kw):
    t, _ = api.teacher(); k = api.klass(t)
    s, su = api.student()
    assert api.join(s, k["join_code"]).status_code == 200
    a = api.assignment(t, k["id"], **kw)
    return t, k, s, su, a


def start_review(api, s, aid):
    api.read_all(s, aid)
    sess = api.call("POST", f"/reviews/{aid}/ready", s).json()
    api.call("POST", f"/reviews/session/{sess['id']}/start", s)
    return sess["id"]


def finish_review(api, s, aid, answers=None):
    api.read_all(s, aid)
    sid = api.run_review(s, aid, answers)
    r = api.call("POST", f"/reviews/session/{sid}/submit", s)
    assert r.status_code == 200, r.text
    return sid


def text_pdf(text: str = "", pad_bytes: int = 0) -> bytes:
    """A small, valid PDF. With text it has one text page; without, one blank page (like a scan with no text layer).
    pad_bytes adds an unreferenced filler stream so size limits can be tested."""
    objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
            "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
            "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>"]
    lines = [text[i:i + 80] for i in range(0, len(text), 80)] if text else []
    content = "BT /F1 10 Tf 40 750 Td 12 TL " + " ".join("(" + l.replace("\\", "").replace("(", "").replace(")", "") + ") '" for l in lines) + " ET" if lines else ""
    objs.append(f"<< /Length {len(content)} >>\nstream\n{content}\nendstream")
    if pad_bytes:
        objs.append(f"<< /Length {pad_bytes} >>\nstream\n" + "0" * pad_bytes + "\nendstream")
    out, offs = b"%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        offs.append(len(out)); out += f"{i} 0 obj\n{o}\nendobj\n".encode("latin-1")
    xref = len(out)
    out += f"xref\n0 {len(objs) + 1}\n0000000000 65535 f \n".encode() + b"".join(f"{o:010d} 00000 n \n".encode() for o in offs)
    out += f"trailer\n<< /Size {len(objs) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    return out
