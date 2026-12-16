# Bookwyrm

AI-guided Socratic reading review for high school English and social studies. CEN 5011, Group 8.

Students read a text, tick off their teacher's checkpoints, then talk it through with Bookwyrm. Bookwyrm asks follow-up questions grounded in the text and never gives answers. It then suggests a level for each learning outcome, quoting the student's own words as evidence. Nothing counts toward a grade until the teacher approves it.

| Part | Stack |
|---|---|
| `web/` | Next.js 15 (TypeScript), Fraunces and Plus Jakarta Sans type, Lucide icons |
| `api/` | FastAPI, SQLAlchemy 2, assessment engine, Gemini adapter |
| Database | PostgreSQL in Docker or production, SQLite for quick local runs and tests |

## Working on this project

Start with `HANDOFF_CHECKLIST.md`, then:

1. `docs/STATUS.md`: what is finished, what is untested, and the next tasks.
2. `CLAUDE.md`: rules and commands. Claude Code reads it automatically.
3. `docs/ARCHITECTURE.md`, `docs/API.md` (plus `docs/openapi.json`) and `docs/DESIGN.md`.

The approved screens are in `design/`, and the course documents (Part 2 Design, Part 3 Verification, final presentation) are in `docs/course/`.

## 1. Add your Gemini key (one line, on your own computer)

```bash
cp api/.env.example api/.env
```

Open `api/.env` and set **one line**. Each teammate uses their own key:

```
GEMINI_API_KEY=your-key-here
```

`.env` is listed in `.gitignore`, so the key never goes into git. Don't paste it in chat, slides or screenshots. To run without the AI (tests, offline rehearsal), set `AI_PROVIDER=mock`.

## 2a. Run everything with Docker (recommended)

```bash
docker compose up --build
```

Open http://localhost:3000. The API docs are at http://localhost:8000/docs.

## 2b. Or run without Docker

```bash
# terminal 1: API
cd api
python -m venv .venv && source .venv/bin/activate     # Windows: .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000

# terminal 2: web
cd web
npm install
npm run dev
```

## Demo accounts (loaded on first start)

| Role | Email | Password |
|---|---|---|
| Teacher | ms.smith@westbrook.k12.fl.us | bookwyrm-teacher |
| Student | marcus.t@westbrook.k12.fl.us | bookwyrm-student |
| Student | priya.s@westbrook.k12.fl.us | bookwyrm-student |
| Student, not yet enrolled (1.5x time, read aloud) | ana.rivera@westbrook.k12.fl.us | bookwyrm-student |

The sign-in page has one-click buttons for Ms. Smith and Marcus. Ana can join with class code **K7Q4MP** to demo the join flow and accommodations.

## Check the Gemini connection

```bash
cd api
python scripts/gemini_smoke.py
```

It prints one follow-up question from the model and checks that a prompt-injection attempt is caught.

## Tests

```bash
cd api
pytest -q
```

60 tests run against the offline mock model, so they are deterministic and free:

* `tests/test_verification.py` has one test per system test case in the Part 3 Verification document, **ST-01 to ST-34**, named and numbered as in the document, plus **ST-35** for voice mode (US-26).
* `tests/test_think_aloud.py` covers the think-aloud channel, confidence, "I don't know yet", the learner model and voice transcription.

`docs/VERIFICATION.md` maps each test case to its test and lists the steps that still need a person (phone QR scan, screen reader, contrast, cross-browser voice, TLS on the host). For ST-18 against a real server: `python scripts/load_test.py --base <staging-url>`.

## Think-aloud and voice

Students can think out loud next to their answer (typed or dictated), say how sure they are, or say "I don't know yet". The AI reads that reasoning as its main evidence, keeps a running picture of how the student reasons on each outcome, and picks its next question to find where their understanding ends. Teachers see the reasoning, a word-for-word transcript of anything spoken, and a "How they reasoned" summary. None of it changes a grade by itself. Details: `docs/THINK_ALOUD.md`.

## EN-2 provider comparison

After two teachers have blind-scored calibration transcripts on the **Grader calibration** tab:

```bash
python scripts/compare_providers.py gemini-3.5-flash gemini-3.1-pro-preview mock
```

## Deploying the online demo

* **API**: any container host (Render, Railway, Fly.io, Cloud Run) using `api/Dockerfile`, plus a managed PostgreSQL. Set `DATABASE_URL`, `GEMINI_API_KEY`, `JWT_SECRET` and `CORS_ORIGINS` as the host's secret environment variables, not in files.
* **Web**: Vercel or the same host using `web/Dockerfile`. Set `API_URL` to the API's public address.
* For a staging copy that runs the clock-based tests, also set `ALLOW_TEST_CLOCK=true`. Never set it in production.

## Project layout

```
api/app/
  main.py               FastAPI app, routers, demo seed on first start
  models.py             users, classes, assignments, outcomes, sessions, ratings, audit, prompt log
  routers/              auth, classes, assignments (authoring), student (reader and review), teacher (grading), quality (calibration, privacy)
  engine/
    orchestrator.py     review loop: timer, coverage, autosave, safety, scoring
    learner_model.py    running picture of how the student reasons, per outcome (context only, never a grade)
    providers.py        Provider interface, GeminiProvider, MockProvider
    guardrails.py       answer-request, manipulation, off-topic and safety filters
    redact.py           removes names and emails before anything reaches the model
    verbs.py            Bloom levels, measurable verbs, default descriptors, reading guides
    kappa.py            quadratic weighted kappa
web/app/                sign-in, teacher studio, student reading room, privacy page
web/components/         shell (sidebar, command palette), UI kit (cards, tables, progress rings, modals, toasts)
```

## Deploying the owner-only copy to Vercel

`vercel.json` deploys `api/` (FastAPI) and `web/` (Next.js) as two services in one Vercel project: `/api/*` goes to FastAPI, everything else to Next.js. On Vercel the owner gate is always on: every page goes to `/gate` and every `/api` call returns 401 until the owner signs in, so nobody else can spend the AI key. Locally the gate is off unless `OWNER_GATE=on`.

Environment variables (Project settings, Environment Variables):

| Name | Value |
| --- | --- |
| `SESSION_SECRET` | 32+ random characters (`python -c "import secrets; print(secrets.token_hex(32))"`) |
| `GATE_PASSWORD` | the owner password, 12+ characters |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`, `OWNER_GITHUB_LOGIN` | optional GitHub sign-in; the OAuth app's callback is `https://<site>/owner/github/callback` |
| `DATABASE_URL` | Postgres (Neon via Vercel Storage sets it). Without it each instance keeps a short-lived SQLite copy in `/tmp` |
| `JWT_SECRET` | another long random string |
| `AI_PROVIDER`, `GEMINI_API_KEY` | `gemini` and the key; leave `AI_PROVIDER` unset for the offline mock |
