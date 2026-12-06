"""Demo data: Ms. Smith's English 10 class reading "The Tell-Tale Heart" (public domain, Poe 1843)."""
from datetime import timedelta

from sqlalchemy.orm import Session

from . import clock
from .engine.verbs import default_descriptors
from .models import Assignment, Checkpoint, Descriptor, Enrollment, Klass, Outcome, Passage, StudyTerm, User
from .routers.assignments import split_passages
from .security import hash_password

TELL_TALE = """TRUE!—nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad? The disease had sharpened my senses—not destroyed—not dulled them. Above all was the sense of hearing acute. I heard all things in the heaven and in the earth. I heard many things in hell. How, then, am I mad? Hearken! and observe how healthily—how calmly I can tell you the whole story.

It is impossible to say how first the idea entered my brain; but once conceived, it haunted me day and night. Object there was none. Passion there was none. I loved the old man. He had never wronged me. He had never given me insult. For his gold I had no desire. I think it was his eye! yes, it was this! He had the eye of a vulture—a pale blue eye, with a film over it. Whenever it fell upon me, my blood ran cold; and so by degrees—very gradually—I made up my mind to take the life of the old man, and thus rid myself of the eye forever.

Now this is the point. You fancy me mad. Madmen know nothing. But you should have seen me. You should have seen how wisely I proceeded—with what caution—with what foresight—with what dissimulation I went to work! I was never kinder to the old man than during the whole week before I killed him. And every night, about midnight, I turned the latch of his door and opened it—oh so gently!

And then, when I had made an opening sufficient for my head, I put in a dark lantern, all closed, closed, that no light shone out, and then I thrust in my head. Oh, you would have laughed to see how cunningly I thrust it in! I moved it slowly—very, very slowly, so that I might not disturb the old man's sleep. It took me an hour to place my whole head within the opening so far that I could see him as he lay upon his bed. Ha! would a madman have been so wise as this?

The old man's terror must have been extreme! It grew louder, I say, louder every moment!—do you mark me well? I have told you that I am nervous: so I am. And now at the dead hour of the night, amid the dreadful silence of that old house, so strange a noise as this excited me to uncontrollable terror.

The officers were satisfied. My manner had convinced them. I was singularly at ease. They sat, and while I answered cheerily, they chatted of familiar things. But, ere long, I felt myself getting pale and wished them gone. My head ached, and I fancied a ringing in my ears: but still they sat and still chatted. The ringing became more distinct.

It grew louder—louder—louder! And still the men chatted pleasantly, and smiled. Was it possible they heard not? Almighty God!—no, no! They heard!—they suspected!—they knew!—they were making a mockery of my horror! "Villains!" I shrieked, "dissemble no more! I admit the deed!—tear up the planks!—here, here!—it is the beating of his hideous heart!\""""

OUTCOMES = [("Students will explain how the narrator's claims of sanity are undercut by his own actions.", "Understand", 0.3),
             ("Students will analyze how Poe uses repetition and pacing to build suspense.", "Analyze", 0.4),
             ("Students will evaluate whether the narrator is reliable, using evidence from the text.", "Evaluate", 0.3)]


def seed(db: Session):
    if db.query(User).filter_by(email="ms.smith@westbrook.k12.fl.us").first():
        return
    t = User(email="ms.smith@westbrook.k12.fl.us", name="Ms. Smith", role="teacher", password_hash=hash_password("bookwyrm-teacher"), tutorial_done=True)
    students = [User(email="ana.rivera@westbrook.k12.fl.us", name="Ana Rivera", role="student", password_hash=hash_password("bookwyrm-student"), extended_time=1.5, read_aloud=True),
                User(email="marcus.t@westbrook.k12.fl.us", name="Marcus Thompson", role="student", password_hash=hash_password("bookwyrm-student")),
                User(email="priya.s@westbrook.k12.fl.us", name="Priya Shah", role="student", password_hash=hash_password("bookwyrm-student"))]
    admin = User(email="admin@westbrook.k12.fl.us", name="District Admin", role="admin", password_hash=hash_password("bookwyrm-admin-01"))
    db.add_all([t, admin, *students]); db.flush()
    k = Klass(teacher_id=t.id, name="English 10, Period 2", subject="English", schedule="Mon and Wed, 9:00 AM", join_code="K7Q4MP")
    db.add(k); db.flush()
    for s in students[1:]:
        db.add(Enrollment(class_id=k.id, student_id=s.id))
    a = Assignment(class_id=k.id, title="The Tell-Tale Heart", author="Edgar Allan Poe", text_type="short story", length_label="short-term",
                   mode="summative", time_limit_min=10, attempts_allowed=1, due_at=clock.now() + timedelta(days=7), published=True)
    db.add(a); db.flush()
    for i, p in enumerate(split_passages(TELL_TALE, 900)):
        db.add(Passage(assignment_id=a.id, idx=i, text=p))
    for i, (txt, lvl, w) in enumerate(OUTCOMES):
        o = Outcome(assignment_id=a.id, idx=i, text=txt, level=lvl, weight=w); db.add(o); db.flush()
        for l, d in default_descriptors(txt).items():
            db.add(Descriptor(outcome_id=o.id, level=l, text=d))
    for term, d in [("unreliable narrator", "A storyteller whose account we can't fully trust."), ("repetition", "Repeating words or phrases for effect."),
                    ("pacing", "How fast or slow events seem to unfold."), ("irony", "A gap between what is said and what is meant or happens."), ("suspense", "Tension about what will happen next.")]:
        db.add(StudyTerm(assignment_id=a.id, term=term, definition=d))
    for i, (prompt, req) in enumerate([("Who is telling the story, and what does he want you to believe?", True),
                                       ("Find two places where the pace speeds up.", True), ("What sound haunts the narrator at the end?", False)]):
        db.add(Checkpoint(assignment_id=a.id, idx=i, prompt=prompt, required=req))
    db.commit()
