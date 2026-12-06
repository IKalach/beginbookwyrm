"""Assignment authoring help: pasted and Word readings, the Project Gutenberg library, AI drafting and AI autocomplete.
All offline: the library is stubbed and the AI is the mock provider."""
import io
import zipfile

import pytest

from app.engine import library
from conftest import PASSAGE

GUTENBERG_RAW = """The Project Gutenberg eBook of A Test Book

*** START OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***

Produced by a volunteer.

CHAPTER I. The Road

""" + ("The old man walked down the long road toward the village, thinking about the storm that had come in the night. " * 12) + """

CHAPTER II. The Village

""" + ("In the village the people gathered at the well and argued about the harvest and the strange lights over the hill. " * 12) + """

*** END OF THE PROJECT GUTENBERG EBOOK A TEST BOOK ***
Licence text that must not reach students.
"""


def _teacher_class(api):
    t, _ = api.teacher(); k = api.klass(t)
    return t, k


def test_long_pasted_reading_is_accepted(api):
    """Pasting a whole book used to fail: form fields are capped at 1 MB. The JSON route takes it."""
    t, k = _teacher_class(api)
    long_text = ("It was a dark and windy night in the village, and nobody slept. " * 200 + "\n\n") * 90  # about 1.2 MB
    assert len(long_text) > 1024 * 1024
    r = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "Long read", "text": long_text, "text_type": "novel", "length_label": "long-term"})
    assert r.status_code == 200, r.text
    assert r.json()["passage_count"] > 50


def test_short_paste_gets_a_plain_message(api):
    t, k = _teacher_class(api)
    r = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "Tiny", "text": "Too short."})
    assert r.status_code == 422 and "too short" in r.json()["detail"]


def test_word_file_upload(api):
    t, k = _teacher_class(api)
    body = "".join(f"<w:p><w:r><w:t>{p}</w:t></w:r></w:p>" for p in PASSAGE.replace("&", "and").replace("<", "").split("\n\n"))
    xml = f'<?xml version="1.0"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>{body}</w:body></w:document>'
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        z.writestr("word/document.xml", xml)
    r = api.call("POST", f"/classes/{k['id']}/assignments", t, data={"title": "Heart", "text_type": "short story", "length_label": "short-term"},
                 files={"file": ("heart.docx", buf.getvalue(), "application/vnd.openxmlformats-officedocument.wordprocessingml.document")})
    assert r.status_code == 200, r.text
    assert r.json()["passage_count"] >= 1


SEARCH_HTML = """<html><body><ul class="results">
<li class="booklink"><a class="link" href="/ebooks/77" accesskey="1"><span class="cell leftcell with-cover"><img class="cover-thumb" src="x.jpg"></span>
<span class="cell content"><span class="title">A Test Book</span><span class="subtitle">Jane Writer</span><span class="extra">1,234 downloads</span></span></a></li>
<li class="booklink"><a class="link" href="/ebooks/78"><span class="cell content"><span class="title">Tales &amp; Poems</span><span class="extra">9 downloads</span></span></a></li>
</ul></body></html>"""


class Resp:
    def __init__(self, status, payload=None, content=b""):
        self.status_code, self._payload, self.content = status, payload, content

    def json(self):
        return self._payload


@pytest.fixture
def fake_gutenberg(monkeypatch):
    calls = []

    def fake_get(url, params=None, **kw):
        calls.append((url, params))
        if url == library.SEARCH:
            return Resp(200, content=SEARCH_HTML.encode())
        if url == library.TEXT_URL.format(id=77):
            return Resp(200, content=("Title: A Test Book\nAuthor: Jane Writer\n\n" + GUTENBERG_RAW).encode())
        if url == library.TEXT_URL.format(id=99):
            return Resp(200, content=b"This is a COPYRIGHTED Project Gutenberg eBook. " + GUTENBERG_RAW.encode())
        return Resp(404)

    library._cache.clear()
    monkeypatch.setattr(library.httpx, "get", fake_get)
    return calls


def test_gutenberg_search_and_book(api, fake_gutenberg):
    t, k = _teacher_class(api)
    r = api.call("GET", "/library/search?q=test", t)
    assert r.status_code == 200, r.text
    res = r.json()["results"]
    assert [(b["id"], b["title"], b["author"]) for b in res] == [(77, "A Test Book", "Jane Writer"), (78, "Tales & Poems", "")]
    assert res[0]["downloads"] == 1234
    # only the search words leave the server, and only to gutenberg.org
    assert fake_gutenberg[0] == (library.SEARCH, {"query": "test", "start_index": 1})

    book = api.call("GET", "/library/books/77", t).json()
    assert (book["title"], book["author"]) == ("A Test Book", "Jane Writer")
    assert "START OF THE PROJECT" not in book["text"] and "Licence text" not in book["text"] and "Produced by" not in book["text"]
    assert [c["title"] for c in book["chapters"]] == ["CHAPTER I. The Road", "CHAPTER II. The Village"]
    ch = book["chapters"][1]
    part = book["text"][ch["start"]:ch["end"]]
    r = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "A Test Book: Chapter II", "author": book["author"], "text": part, "text_type": "chapter"})
    assert r.status_code == 200, r.text
    r = api.call("GET", "/library/books/99", t)
    assert r.status_code == 422 and "copyright" in r.json()["detail"]


def test_anthology_titles_become_parts():
    """A volume of tales has each title on its own line in capitals, not "Chapter N"."""
    body = ("The old man slept and the lantern burned low while the narrator waited in the dark. " * 10 + "\n\n") * 2
    text = "CONTENTS\n\nTHE TELL-TALE HEART\n\nTHE BLACK CAT\n\n\nTHE TELL-TALE HEART.\n\n" + body + "\nTHE BLACK CAT.\n\nI.\n\n" + body + "\nII.\n\n" + body
    parts = library.chapters(text)
    assert [p["title"] for p in parts] == ["The Tell-Tale Heart", "The Black Cat"]
    assert "lantern" in text[parts[0]["start"]:parts[0]["end"]]


def test_search_falls_back_to_gutendex(api, monkeypatch):
    t, _ = api.teacher()

    def fake_get(url, params=None, **kw):
        if url == library.SEARCH:
            return Resp(503)
        if url == library.CATALOGUE:
            return Resp(200, {"count": 2, "next": None, "results": [
                {"id": 77, "title": "A Test Book", "authors": [{"name": "Writer, Jane"}], "copyright": False,
                 "formats": {"text/plain; charset=utf-8": "https://example.test/77.txt"}},
                {"id": 78, "title": "Still in copyright", "authors": [], "copyright": True, "formats": {"text/plain": "x"}}]})
        return Resp(404)
    monkeypatch.setattr(library.httpx, "get", fake_get)
    res = api.call("GET", "/library/search?q=test", t).json()["results"]
    assert [(b["id"], b["author"]) for b in res] == [(77, "Jane Writer")]  # copyrighted entries left out


def test_browse_shelves_without_a_title(api, fake_gutenberg):
    """A teacher can see what the library has before knowing a title: shelves, most downloaded first."""
    t, _ = api.teacher()
    shelves = api.call("GET", "/library/topics", t).json()
    assert shelves[0] == {"id": "popular", "label": "Most popular", "group": ""}
    assert {"id": "poetry", "label": "Poetry", "group": "Genre"} in shelves and len(shelves) > 20
    res = api.call("GET", "/library/browse?topic=popular", t).json()["results"]
    assert [b["id"] for b in res] == [77, 78]
    assert fake_gutenberg[-1] == (library.SEARCH, {"query": "l.en", "start_index": 1, "sort_order": "downloads"})
    api.call("GET", "/library/browse?topic=poetry&page=2", t)
    assert fake_gutenberg[-1] == (library.SEARCH, {"query": "s.Poetry l.en", "start_index": 26, "sort_order": "downloads"})
    assert api.call("GET", "/library/browse?topic=nope", t).status_code == 422
    s, _ = api.student()
    assert api.call("GET", "/library/browse", s).status_code in (403, 404)


def test_several_genres_and_search_within_them(api, monkeypatch):
    """Genres are a filter, not a single shelf: several can be picked, and search words stay within them."""
    t, _ = api.teacher()
    seen = []

    def page(*books):
        items = "".join(f'<li class="booklink"><a href="/ebooks/{i}"><span class="title">{n}</span>'
                        f'<span class="extra">{d} downloads</span></a></li>' for i, n, d in books)
        return Resp(200, content=f"<ul>{items}</ul>".encode())

    def fake_get(url, params=None, **kw):
        seen.append(params["query"])
        if "s.Poetry" in params["query"]:
            return page((1, "Beowulf", "900"), (3, "Shared", "50"))
        return page((2, "Hamlet", "2,000"), (3, "Shared", "50"))
    monkeypatch.setattr(library.httpx, "get", fake_get)
    res = api.call("GET", "/library/browse?topic=poetry&topic=drama", t).json()["results"]
    assert [b["title"] for b in res] == ["Hamlet", "Beowulf", "Shared"]  # merged, most read first, no repeats
    assert seen == ["s.Poetry l.en", "s.Drama l.en"]
    seen.clear()
    api.call("GET", "/library/search?q=raven&topic=poetry", t)
    assert seen == ["raven s.Poetry"]
    too_many = "&".join(f"topic={x['id']}" for x in api.call("GET", "/library/topics", t).json()[1:10])
    assert api.call("GET", f"/library/browse?{too_many}", t).status_code == 422


def test_browse_falls_back_to_gutendex_topics(api, monkeypatch):
    t, _ = api.teacher()
    seen = []

    def fake_get(url, params=None, **kw):
        seen.append((url, params))
        if url == library.SEARCH:
            return Resp(200, content=b"<html>No results</html>")
        if url == library.CATALOGUE:
            return Resp(200, {"count": 1, "next": "x", "results": [
                {"id": 1065, "title": "The Raven", "authors": [{"name": "Poe, Edgar Allan"}], "copyright": False, "formats": {"text/plain": "x"}}]})
        return Resp(404)
    monkeypatch.setattr(library.httpx, "get", fake_get)
    res = api.call("GET", "/library/browse?topic=poetry", t).json()
    assert [b["title"] for b in res["results"]] == ["The Raven"] and res["has_more"]
    assert seen[-1] == (library.CATALOGUE, {"languages": "en", "page": 1, "topic": "Poetry"})


def test_library_is_for_teachers_and_fails_politely(api, monkeypatch):
    s, _ = api.student()
    assert api.call("GET", "/library/search?q=poe", s).status_code in (403, 404)
    t, _ = api.teacher()

    def down(*a, **kw):
        raise library.httpx.ConnectError("offline")
    monkeypatch.setattr(library.httpx, "get", down)
    r = api.call("GET", "/library/search?q=poe", t)
    assert r.status_code == 502 and "paste the text" in r.json()["detail"]


def test_ai_draft_previews_then_applies(api):
    t, k = _teacher_class(api)
    a = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "The Tell-Tale Heart", "text": PASSAGE}).json()
    r = api.call("POST", f"/assignments/{a['id']}/ai/draft", t, json={"outcome_count": 3})
    assert r.status_code == 200, r.text
    d = r.json()["draft"]
    assert len(d["outcomes"]) == 3 and r.json()["assignment"] is None
    for o in d["outcomes"]:
        assert o["text"].startswith("Students will") and o["level"] in ("Understand", "Analyze", "Evaluate")
        assert not o["check"]["vague"]  # measurable verbs only
        assert all(o["descriptors"][str(l)] for l in (1, 2, 3, 4))
    assert d["checkpoints"] and d["terms"]
    # preview saved nothing
    assert api.call("GET", f"/assignments/{a['id']}", t).json()["outcomes"] == []

    r = api.call("POST", f"/assignments/{a['id']}/ai/draft", t, json={"outcome_count": 2, "apply": True, "goals": "understand the narrator's guilt"})
    na = r.json()["assignment"]
    assert len(na["outcomes"]) == 2 and na["checkpoints"]
    first = na["outcomes"][0]["text"]
    assert "guilt" in first and "understand" not in first.lower()  # the teacher's goal, rewritten with a measurable verb
    # the drafted assignment can be published as is
    assert api.call("POST", f"/assignments/{a['id']}/publish", t).status_code == 200


def test_ai_autocomplete_fields(api):
    t, k = _teacher_class(api)
    a = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "The Tell-Tale Heart", "text": PASSAGE}).json()
    done = lambda **b: api.call("POST", f"/assignments/{a['id']}/ai/complete", t, json=b)  # noqa: E731

    r = done(field="outcome", draft="understand why the narrator says he is not mad", level="Evaluate").json()
    assert r["text"].startswith("Students will evaluate") and r["level"] == "Evaluate" and "evidence" in r["text"]
    r = done(field="outcome", draft="students will compare the narrator's calm words with his actions").json()
    assert r["level"] == "Analyze" and r["text"].startswith("Students will compare")
    r = done(field="outcome", draft="", level="Understand").json()
    assert r["text"].startswith("Students will explain")
    r = done(field="descriptor", outcome="Students will analyze how Poe builds suspense.", rubric_level=3).json()
    assert "analyze" in r["text"]
    assert done(field="checkpoint").json()["text"]
    assert done(field="nonsense").status_code == 422


def test_ai_help_is_owner_only(api):
    t, k = _teacher_class(api)
    a = api.call("POST", f"/classes/{k['id']}/assignments/text", t, json={"title": "Mine", "text": PASSAGE}).json()
    other, _ = api.teacher("Mr. Other")
    assert api.call("POST", f"/assignments/{a['id']}/ai/draft", other, json={}).status_code == 404
    assert api.call("POST", f"/assignments/{a['id']}/ai/complete", other, json={"field": "outcome"}).status_code == 404


def test_readings_keep_the_original_line_layout():
    """Verse and plays keep their line breaks; prose wrapped to fit a column (as in Gutenberg files) is joined back into paragraphs."""
    import textwrap
    from app.routers.assignments import split_passages
    prose = ("It is true that I had been very dreadfully nervous, but why will you say that I am mad? The disease had sharpened "
             "my senses, not destroyed, not dulled them. Above all was the sense of hearing acute. I heard all things in the heaven.")
    play = "THE PROLOGUE\n\n    Enter Chorus.\n\nCHORUS.\nTwo households, both alike in dignity,\nIn fair Verona, where we lay our scene,\nFrom ancient grudge break to new mutiny,"
    out = split_passages("\n\n".join([textwrap.fill(prose, 70)] * 3 + [play]))
    assert out[0] == prose                                   # wrapped prose is one flowing paragraph again
    assert out[3] == "THE PROLOGUE\n\nEnter Chorus."        # headings stay together, on their own lines
    assert out[4].startswith("CHORUS.\nTwo households, both alike in dignity,\nIn fair Verona")  # every verse line kept


def test_contents_entry_is_not_listed_as_a_part():
    """A play's contents page ends with "ACT V"; the cast list and prologue after it are the opening pages, not Act V."""
    from app.engine.library import chapters
    filler = "Words of the play go here, line after line of verse. " * 12
    contents = "Contents\n\nACT I\nScene I. A street.\n\nACT V\nScene I. Mantua.\n\n"
    cast = "Dramatis Personae\n\nESCALUS, Prince of Verona.\n" + "THE PROLOGUE\n\n" + filler + "\n\n"
    acts = "".join(f"ACT {n}\n\nSCENE I. A place.\n\n{filler}\n\n" for n in ("I", "II", "III", "IV", "V"))
    titles = [c["title"] for c in chapters(contents + cast + acts)]
    assert titles == ["Opening pages", "ACT I", "ACT II", "ACT III", "ACT IV", "ACT V"]
