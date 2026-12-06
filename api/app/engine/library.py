"""Project Gutenberg as a free library of public-domain texts.

Search goes through Gutendex (https://gutendex.com), an open JSON catalogue of Project Gutenberg. The book text comes
from gutenberg.org as plain text. We strip Project Gutenberg's header and footer (its licence allows that for
public-domain works once the trademark is removed) and offer the chapters so a teacher can assign one part.
Nothing about students or teachers is sent: only the search words and the book id.
"""
import re
from collections import OrderedDict

import httpx

CATALOGUE = "https://gutendex.com/books/"
TEXT_FALLBACK = "https://www.gutenberg.org/cache/epub/{id}/pg{id}.txt"
HEADERS = {"User-Agent": "Bookwyrm-classroom-reader/1.0"}
TIMEOUT = 20.0
_cache: "OrderedDict[int, dict]" = OrderedDict()

CHAPTER = re.compile(r"^\s*((?:CHAPTER|Chapter|BOOK|Book|PART|Part|STAVE|Stave|ACT|Act|LETTER|Letter)\s+[IVXLCDM\d]+\b[^\n]{0,80}|[IVXLC]{1,7}\.\s*[^\n]{0,60})\s*$", re.M)


class LibraryError(Exception):
    pass


def _get(url: str, **params) -> httpx.Response:
    try:
        r = httpx.get(url, params=params or None, headers=HEADERS, timeout=TIMEOUT, follow_redirects=True)
    except httpx.HTTPError as e:
        raise LibraryError(str(e)) from e
    if r.status_code != 200:
        raise LibraryError(f"HTTP {r.status_code}")
    return r


def _book(b: dict) -> dict:
    authors = [a.get("name", "") for a in b.get("authors", [])]
    # Gutenberg writes "Poe, Edgar Allan"; show "Edgar Allan Poe"
    nice = [" ".join(reversed([x.strip() for x in n.split(",", 1)])) if "," in n else n for n in authors]
    fmts = b.get("formats", {})
    return {"id": b["id"], "title": b.get("title", "").strip(), "author": ", ".join(nice), "subjects": b.get("subjects", [])[:4],
            "languages": b.get("languages", []), "downloads": b.get("download_count", 0),
            "has_text": any(k.startswith("text/plain") for k in fmts), "formats": fmts}


def search(q: str, page: int = 1) -> dict:
    r = _get(CATALOGUE, search=q.strip(), languages="en", page=max(1, page))
    data = r.json()
    books = [_book(b) for b in data.get("results", []) if not b.get("copyright")]
    for b in books:
        b.pop("formats", None)
    return {"count": data.get("count", 0), "results": [b for b in books if b["has_text"]], "has_more": bool(data.get("next"))}


def strip_boilerplate(raw: str) -> str:
    text = raw.replace("\r\n", "\n").replace("﻿", "")
    start = re.search(r"\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG E(?:BOOK|TEXT)[^\n]*\*\*\*", text, re.I)
    end = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG E(?:BOOK|TEXT)", text, re.I)
    if start:
        text = text[start.end():]
        end = re.search(r"\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG E(?:BOOK|TEXT)", text, re.I)
    if end:
        text = text[:end.start()]
    # drop the producer credit lines that sit just after the start marker
    text = re.sub(r"\A\s*(?:Produced by|E-text prepared by|Transcribed from)[^\n]*(?:\n[^\n]+)*\n\s*\n", "", text)
    return text.strip()


def chapters(text: str) -> list[dict]:
    """Chapter headings with character offsets, so the teacher can assign one part of a long book."""
    marks = [m for m in CHAPTER.finditer(text)]
    # a table of contents lists every heading close together; keep the last run of headings that have text between them
    out = []
    for i, m in enumerate(marks):
        end = marks[i + 1].start() if i + 1 < len(marks) else len(text)
        if end - m.end() < 400:
            continue
        out.append({"title": m.group(1).strip(), "start": m.start(), "end": end, "words": len(text[m.end():end].split())})
    return out if len(out) >= 2 else []


def fetch_book(book_id: int) -> dict:
    if book_id in _cache:
        _cache.move_to_end(book_id)
        return _cache[book_id]
    meta = _book(_get(f"{CATALOGUE}{book_id}").json())
    fmts = meta.pop("formats")
    url = next((fmts[k] for k in ("text/plain; charset=utf-8", "text/plain; charset=us-ascii", "text/plain") if k in fmts and not fmts[k].endswith(".zip")),
               TEXT_FALLBACK.format(id=book_id))
    r = _get(url)
    raw = r.content.decode("utf-8", "ignore")
    text = strip_boilerplate(raw)
    if len(text) < 40:
        raise LibraryError("empty text")
    book = dict(meta, text=text, chapters=chapters(text), words=len(text.split()), source=f"https://www.gutenberg.org/ebooks/{book_id}")
    _cache[book_id] = book
    while len(_cache) > 12:
        _cache.popitem(last=False)
    return book
