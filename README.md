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

27 system tests mapped to the Part 3 Verification document run against the offline mock model, so they are deterministic and free.

| Test | What it proves |
|---|---|
| ST-01 | Teacher sign-up needs a school email and a 12-character password; duplicates are refused |
| ST-02 | 5 failed logins lock the account for 15 minutes; 30 minutes idle signs you out |
| ST-03 | Wrong join codes get one generic message; codes are case-insensitive |
| ST-09, ST-10 | 1–6 outcomes, each with a Bloom level; vague verbs flagged with measurable suggestions |
| ST-12 | Publishing is blocked until every outcome has a Proficient descriptor |
| ST-13 | PDFs over 20 MB are refused with a clear message |
| ST-15 | Ready stays locked until required checkpoints are done; students never see outcomes |
| ST-16 | The question stays hidden until Start; the server timer closes the review after a 30 s grace period |
| ST-17 | Every question is grounded in a passage; higher-order outcomes get evidence questions |
| ST-19 | Submit unlocks only after every outcome has been probed |
| ST-20, ST-21 | Answer requests and manipulation are refused and logged; 30-prompt red-team suite, at least 29 blocked |
| ST-22 | The student's answer is saved before the AI replies, even if the model is down |
| ST-23 | Ratings quote 1–3 verbatim lines from the student; no quote means low confidence |
| ST-24 | Teacher overrides are audited with before and after values; students see grades only after approval |
| ST-25 | Gradebook sorts six ways and exports CSV |
| ST-26 | Quadratic weighted kappa for grader calibration |
| ST-27 | Heat map of approved ratings with the outcome most worth reteaching |
| ST-28 | Risk language shows 988 resources, alerts the teacher, and excludes the review from auto-grading |
| ST-29 | Another teacher, or a student, gets "not found" for records that aren't theirs |
| ST-30 | Prompts sent to the model contain no names or emails, only a random code |
| ST-31 | Extended time is applied automatically |
| ST-32, ST-33 | Practice feedback is released at once; the survey is optional and aggregate-only |
| ST-34 | Attempt limits, and the teacher can grant another attempt |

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
    providers.py        Provider interface, GeminiProvider, MockProvider
    guardrails.py       answer-request, manipulation, off-topic and safety filters
    redact.py           removes names and emails before anything reaches the model
    verbs.py            Bloom levels, measurable verbs, default descriptors, reading guides
    kappa.py            quadratic weighted kappa
web/app/                sign-in, teacher studio, student reading room, privacy page
web/components/         shell (sidebar, command palette), UI kit (cards, tables, progress rings, modals, toasts)
```
