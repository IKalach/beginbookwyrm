"""Project Gutenberg as a free library of public-domain texts.

Search uses gutenberg.org's own catalogue search, with Gutendex (https://gutendex.com, an open JSON mirror of the
catalogue) only as a fallback, because Gutendex is often slow or down. The book text and its title and author come
from gutenberg.org's plain-text file. We strip Project Gutenberg's header and footer (its licence allows that for
public-domain works once the trademark is removed) and offer the chapters so a teacher can assign one part.
Nothing about students or teachers is sent: only the search words and the book id.
"""
import re
from collections import OrderedDict

import httpx

SEARCH = "https://www.gutenberg.org/ebooks/search/"
CATALOGUE = "https://gutendex.com/books/"
TEXT_URL = "https://www.gutenberg.org/cache/epub/{id}/pg{id}.txt"
HEADERS = {"User-Agent": "Bookwyrm-classroom-reader/1.0"}
TIMEOUT = 20.0
FALLBACK_TIMEOUT = 8.0
BOOKLINK = re.compile(r'<li class="booklink">(.*?)</li>', re.S)
_cache: "OrderedDict[int, dict]" = OrderedDict()

CHAPTER = re.compile(r"^\s*((?:CHAPTER|Chapter|BOOK|Book|PART|Part|STAVE|Stave|ACT|Act|LETTER|Letter)\s+[IVXLCDM\d]+\b[^\n]{0,80}|[IVXLC]{1,7}\.\s*[^\n]{0,60})\s*$", re.M)


class LibraryError(Exception):
    pass


def _get(url: str, timeout: float = TIMEOUT, **params) -> httpx.Response:
    try:
        r = httpx.get(url, params=params or None, headers=HEADERS, timeout=timeout, follow_redirects=True)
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


def _unescape(t: str) -> str:
    import html
    return html.unescape(re.sub(r"<[^>]+>", "", t)).strip()


def _search_gutenberg(q: str, page: int, sort: str | None = None) -> dict:
    """Parse gutenberg.org's search results page: one <li class="booklink"> per book."""
    params = {"query": q.strip(), "start_index": (max(1, page) - 1) * 25 + 1}
    if sort:
        params["sort_order"] = sort
    r = _get(SEARCH, **params)
    page_html = r.content.decode("utf-8", "ignore")
    books = []
    for item in BOOKLINK.findall(page_html):
        m = re.search(r'href="/ebooks/(\d+)"', item)
        title = re.search(r'<span class="title">(.*?)</span>', item, re.S)
        if not m or not title:
            continue
        sub = re.search(r'<span class="subtitle">(.*?)</span>', item, re.S)
        dl = re.search(r'<span class="extra">\s*([\d,]+)\s*download', item)
        books.append({"id": int(m.group(1)), "title": _unescape(title.group(1)), "author": _unescape(sub.group(1)) if sub else "",
                      "subjects": [], "languages": ["en"], "downloads": int(dl.group(1).replace(",", "")) if dl else 0, "has_text": True})
    return {"count": len(books), "results": books, "has_more": "start_index=" in page_html and len(books) >= 25}


def _search_gutendex(q: str, page: int, topic: str | None = None) -> dict:
    params = {"languages": "en", "page": max(1, page)}
    if q.strip():
        params["search"] = q.strip()
    if topic:
        params["topic"] = topic  # Gutendex matches this against subjects and bookshelves; results come most downloaded first
    r = _get(CATALOGUE, timeout=FALLBACK_TIMEOUT, **params)
    data = r.json()
    books = [_book(b) for b in data.get("results", []) if not b.get("copyright")]
    for b in books:
        b.pop("formats", None)
    return {"count": data.get("count", 0), "results": [b for b in books if b["has_text"]], "has_more": bool(data.get("next"))}


def search(q: str, page: int = 1, topic: str | None = None) -> dict:
    """Title or author words, optionally only on one shelf."""
    subject = _TOPIC.get(topic) if topic else None
    try:
        res = _search_gutenberg(f"{q.strip()} s.{subject}" if subject else q, page)
        if res["results"]:
            return res
    except LibraryError:
        pass
    return _search_gutendex(q, page, topic=subject)


# Shelves a teacher can browse without a title in mind: (id, label, Gutenberg subject words). None means the whole catalogue.
TOPICS = [
    ("popular", "Most popular", None, ""),
    ("short-stories", "Short stories", "Short stories", "Genre"),
    ("poetry", "Poetry", "Poetry", "Genre"),
    ("drama", "Plays", "Drama", "Genre"),
    ("gothic", "Gothic and horror", "Horror tales", "Genre"),
    ("science-fiction", "Science fiction", "Science fiction", "Genre"),
    ("adventure", "Adventure", "Adventure stories", "Genre"),
    ("mythology", "Myths and legends", "Mythology", "Genre"),
    ("epic", "Epic poetry", "Epic poetry", "Genre"),
    ("fairy-tales", "Fairy tales and fables", "Fairy tales", "Genre"),
    ("mystery", "Detective and mystery", "Detective and mystery stories", "Genre"),
    ("historical-fiction", "Historical fiction", "Historical fiction", "Genre"),
    ("war-stories", "War stories", "War stories", "Genre"),
    ("love-stories", "Love stories", "Love stories", "Genre"),
    ("humor", "Humor and satire", "Humorous stories", "Genre"),
    ("essays", "Essays", "Essays", "Genre"),
    ("autobiography", "Autobiography and memoir", "Autobiographies", "Genre"),
    ("biography", "Biography", "Biography", "Genre"),
    ("slave-narratives", "Slave narratives", "Slave narratives", "History and ideas"),
    ("us-history", "American history", "United States -- History", "History and ideas"),
    ("american-revolution", "American Revolution", "United States -- History -- Revolution, 1775-1783", "History and ideas"),
    ("civil-war", "American Civil War", "United States -- History -- Civil War, 1861-1865", "History and ideas"),
    ("world-war-1", "World War I", "World War, 1914-1918", "History and ideas"),
    ("ancient-greece", "Ancient Greece", "Greece -- History", "History and ideas"),
    ("ancient-rome", "Ancient Rome", "Rome -- History", "History and ideas"),
    ("world-history", "World history", "History", "History and ideas"),
    ("womens-rights", "Women's rights", "Women's rights", "History and ideas"),
    ("economics", "Economics", "Economics", "History and ideas"),
    ("speeches", "Speeches", "Speeches", "History and ideas"),
    ("politics", "Government and politics", "Political science", "History and ideas"),
    ("philosophy", "Philosophy", "Philosophy", "History and ideas"),
]
_TOPIC = {t[0]: t[2] for t in TOPICS}


def topics() -> list[dict]:
    return [{"id": i, "label": label, "group": group} for i, label, _, group in TOPICS]


def _shelf(topic: str, page: int) -> dict:
    subject = _TOPIC[topic]
    try:
        # gutenberg.org's search takes "s." for a subject and "l." for a language
        res = _search_gutenberg(f"s.{subject} l.en" if subject else "l.en", page, sort="downloads")
        if res["results"]:
            return res
    except LibraryError:
        pass
    return _search_gutendex("", page, topic=subject)


def _merge(fetch, wanted: list[str]) -> dict:
    """Ask each shelf in turn and merge the answers, most downloaded first, without repeats."""
    seen, books, more, errors = set(), [], False, 0
    for t in wanted:
        try:
            res = fetch(t)
        except LibraryError:
            errors += 1
            continue
        more = more or res["has_more"]
        for b in res["results"]:
            if b["id"] not in seen:
                seen.add(b["id"]); books.append(b)
    if errors == len(wanted):
        raise LibraryError("no shelf answered")
    books.sort(key=lambda b: -(b.get("downloads") or 0))
    return {"count": len(books), "results": books, "has_more": more}


def search_shelves(q: str, topics: list[str], page: int = 1) -> dict:
    wanted = [t for t in dict.fromkeys(topics) if t != "popular"]
    if any(t not in _TOPIC for t in wanted):
        raise LibraryError("unknown topic")
    if not wanted:
        return search(q, page)
    return _merge(lambda t: search(q, page, t), wanted)


def browse(topic: str | list[str] = "popular", page: int = 1) -> dict:
    """Books on one or more shelves, most downloaded first. Only the shelves' subject words leave the server.
    Several shelves are fetched one by one and merged, because gutenberg.org's search would only find books on all of them."""
    wanted = [topic] if isinstance(topic, str) else list(dict.fromkeys(topic))
    wanted = [t for t in wanted if t != "popular"] or ["popular"]
    if any(t not in _TOPIC for t in wanted):
        raise LibraryError("unknown topic")
    if len(wanted) == 1:
        return _shelf(wanted[0], page)
    return _merge(lambda t: _shelf(t, page), wanted)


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


CAPS_TITLE = re.compile(r"(?:^|\n)[ \t]*\n[ \t]*([A-Z][A-Z0-9 ,.'’\-—:;!?&]{3,80})[ \t]*\n[ \t]*\n")


SMALL = {"a", "an", "and", "as", "at", "but", "by", "for", "in", "of", "on", "or", "the", "to", "with"}


def _nice_title(caps: str) -> str:
    """'LANDOR'S COTTAGE' -> "Landor's Cottage", 'VOLUME II' -> 'Volume II', 'THE FALL OF THE HOUSE' -> 'The Fall of the House'."""
    out = []
    for i, w in enumerate(caps.split()):
        core = w.strip(".,;:!?—-")
        if re.fullmatch(r"[IVXLC]+", core):
            out.append(w)
        elif i and w.lower() in SMALL:
            out.append(w.lower())
        else:
            out.append(re.sub(r"[^\W\d_][\w’']*", lambda m: m.group(0)[:1].upper() + m.group(0)[1:].lower(), w))
    return " ".join(out)


def _sections(text: str, marks: list[tuple[int, int, str]]) -> list[dict]:
    """Turn heading positions into sections, skipping table-of-contents runs (headings with little text between)."""
    out = []
    for i, (start, head_end, title) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else len(text)
        if end - head_end < 400:
            continue
        out.append({"title": title, "start": start, "end": end, "words": len(text[head_end:end].split())})
    # A heading that comes back later was a contents-page entry (e.g. the last "ACT V" before the cast list and prologue
    # of a play): what follows it is the book's opening pages, not that part.
    later = [x["title"].lower() for x in out]
    for i, sec in enumerate(out):
        if sec["title"].lower() in later[i + 1:]:
            sec["title"] = "Opening pages"
    return out


def chapters(text: str) -> list[dict]:
    """Chapter headings with character offsets, so the teacher can assign one part of a long book.
    Novels use "CHAPTER I"-style headings; anthologies (e.g. a volume of Poe's tales) put each title on its own line in capitals."""
    named, roman = [], []
    for m in CHAPTER.finditer(text):
        (roman if re.match(r"[IVXLC]{1,7}\.", m.group(1)) else named).append((m.start(), m.end(), m.group(1).strip()))
    out = _sections(text, named)
    if len(out) >= 2:
        return out
    caps = []
    for m in CAPS_TITLE.finditer(text):
        title = m.group(1).strip().rstrip(".")
        if len(title.split()) > 12 or sum(c.isalpha() for c in title) < 4:
            continue
        caps.append((m.start(1), m.end(1), _nice_title(title) if title.isupper() else title))
    out = _sections(text, caps)
    if len(out) >= 2:
        return out
    out = _sections(text, roman)
    return out if len(out) >= 2 else []


def header_field(raw: str, name: str) -> str:
    m = re.search(rf"^{name}:\s*(.+(?:\n[ \t]+.+)*)", raw[:6000], re.M)
    return re.sub(r"\s+", " ", m.group(1)).strip() if m else ""


def fetch_book(book_id: int) -> dict:
    """The plain text straight from gutenberg.org; title and author come from the file's own header."""
    if book_id in _cache:
        _cache.move_to_end(book_id)
        return _cache[book_id]
    raw = _get(TEXT_URL.format(id=book_id)).content.decode("utf-8", "ignore")
    if re.search(r"copyrighted Project Gutenberg eBook", raw[:8000], re.I):
        raise LibraryError("copyrighted")
    text = strip_boilerplate(raw)
    if len(text) < 40:
        raise LibraryError("empty text")
    title = header_field(raw, "Title") or f"Project Gutenberg book {book_id}"
    author = header_field(raw, "Author")
    book = {"id": book_id, "title": title, "author": author, "text": text, "chapters": chapters(text), "words": len(text.split()),
            "source": f"https://www.gutenberg.org/ebooks/{book_id}"}
    _cache[book_id] = book
    while len(_cache) > 12:
        _cache.popitem(last=False)
    return book
