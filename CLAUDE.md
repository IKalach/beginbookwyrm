# Bookwyrm: notes for Claude

Bookwyrm is an AI-guided Socratic reading review for high school English and social studies (CEN 5011, FIU, Group 8). A student reads an assigned text, ticks off the teacher's checkpoints, then has a short timed conversation with the AI. The AI asks follow-up questions grounded in the text and never gives answers. It then suggests a level (1 to 4) for each learning outcome, quoting the student's own words as evidence. A teacher reviews, can change any rating, and approves before a graded review counts.

Read `docs/STATUS.md` first: it says what is finished, what is untested and what to build next. `docs/VERIFICATION.md` maps every Part 3 test case to its test, and `docs/THINK_ALOUD.md` explains the think-aloud channel, learner model and voice mode.

## Layout

```
api/                FastAPI backend and the assessment engine (Python 3.12)
  app/main.py       app, CORS, routers, demo seed on first start
  app/models.py     SQLAlchemy 2.0 models (one file)
  app/routers/      auth, classes, assignments (authoring), student, teacher, quality (calibration, privacy)
  app/engine/       orchestrator (review loop), providers (Gemini + Mock), guardrails, redact, verbs, kappa
  app/clock.py      movable app clock; ALWAYS use clock.now(), never datetime.now()
  tests/            test_verification.py: one test per Part 3 test case, ST-01 to ST-35, named as in the document
                    test_think_aloud.py: think-aloud, confidence, learner model, voice; harness.py: EN-3 personas
                    test_authoring.py: pasted/Word readings, Gutenberg library (stubbed), AI draft and autocomplete
  scripts/          gemini_smoke.py (check the key), compare_providers.py (EN-2)
web/                Next.js 15 App Router, TypeScript, client components
  app/              pages: / (sign-in), /teacher/**, /student/**, /privacy
  components/       shell.tsx (auth context, sidebar, command palette), ui.tsx (UI kit)
  lib/api.ts        fetch wrapper; /api/* is proxied to the backend by next.config.mjs
design/             approved Claude Design canvas files (.dc.html) and screenshots: the visual source of truth
docs/               ARCHITECTURE, API (+ openapi.json), DESIGN, STATUS, course documents
```

## Commands

```bash
# backend
cd api && pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000          # http://localhost:8000/docs
pytest -q                                          # 74 tests, offline, about a minute

# frontend
cd web && npm install && npm run dev               # http://localhost:3000
npm run build                                      # must pass before any PR

# everything with PostgreSQL
docker compose up --build
```

Demo logins (seeded on first start): teacher `ms.smith@westbrook.k12.fl.us` / `bookwyrm-teacher`; students `marcus.t@...`, `priya.s@...` / `bookwyrm-student`; `ana.rivera@...` is not enrolled and joins with code `K7Q4MP`.

## Rules

- **Secrets.** The Gemini and Deepgram keys live only in `api/.env` (`GEMINI_API_KEY`, `DEEPGRAM_API_KEY`). Never commit `.env`, never print the key, never put it in code, tests, docs or the frontend. `api/.env.example` is the template.
- **Tests use the mock model.** `AI_PROVIDER=mock` is forced in `tests/conftest.py`. Never make a test call Gemini.
- **Run `pytest -q` and `npm run build` after every change.** Add or update the `test_stNN_*` test in `test_verification.py` when you change behaviour a Part 3 test case covers. ST numbers must match the Verification document (Section 12), and `docs/VERIFICATION.md` must stay in step.
- **Think-aloud is evidence, not a grade.** The student's `thinking`, `confidence` and "I don't know" go to the model (redacted) and feed the learner model, but never set a level by themselves. Safety and manipulation checks run on thinking too; answer-request and off-topic checks run on the answer only.
- **Voice.** Audio goes to one transcription service only for transcription and is never stored; only `VoiceClip.transcript` is kept. The service is chosen in `api/.env` only (`TRANSCRIBER`, `engine/transcribe.py`): Gemini Flash-Lite by default, Deepgram nova-3 if `DEEPGRAM_API_KEY` is set, always with fillers and `[pause]` marks kept and Deepgram's `mip_opt_out` on. Never let students or teachers pick it. `python scripts/check_ai.py` checks the keys without printing them.
- **Time.** Use `app.clock.now()` / `clock.aware()` for anything time-based (timers, lockout, idle sign-out, retention), so tests can move the clock.
- **Privacy is a requirement, not a nice-to-have.** Everything sent to a model goes through `engine/redact.py`; students appear only as their pseudonym (`S-xxxxxxxx`). Records a user may not see return 404, not 403 (`deps.NOT_FOUND`). Survey results are aggregate only.
- **The AI never decides a grade.** Ratings are suggestions; summative grades count only after `POST /reviews/session/{id}/approve`. Every override and approval writes an `AuditLog` row with before and after values. Integrity signals never change a grade.
- **Safety path.** Risk language (`guardrails.SAFETY`) creates a `SafetyAlert`, shows 988 and trusted-adult resources, and sets `exclude_auto_grading`. Do not weaken this.
- **Guardrails.** Answer requests and prompt manipulation are refused and logged as `IntegrityEvent`s. `test_st20` requires at least 29 of the 30 red-team prompts to be blocked; also check that normal story answers are not blocked.
- **Provider adapter.** New model vendors implement `Provider.turn()`, `Provider.score()`, `Provider.transcribe()`, `Provider.draft()` and `Provider.complete()` in `engine/providers.py` and return the same JSON shapes. Keep `MockProvider` deterministic.
- **Authoring help.** The AI only suggests outcomes, rubric text, terms and checkpoints (`routers/authoring.py`); nothing is saved unless the teacher asks. Outcomes follow Bloom's revised taxonomy with one measurable verb (`AUTHOR_SYSTEM`). The free library is Project Gutenberg, searched on gutenberg.org with Gutendex as fallback (`engine/library.py`): only search words and book ids leave the server, and tests stub it.
- **No schema changes without a migration path.** Teachers' machines already have a `bookwyrm.db`; `create_all` won't add columns to it. Until Alembic exists, prefer features that need no new columns.
- **Schema changes.** Tables are created with `Base.metadata.create_all` (no migrations yet). For a local schema change delete `api/bookwyrm.db`. Add Alembic before anything goes to production.
- **TypeScript stays on 5.x.** Next 15 can't load TypeScript 7. Keep `typescript@5.9` in `web/package.json`.

## Design

The approved look is the Claude Design canvas in `design/` (see `docs/DESIGN.md`): warm white pages, one light-red accent `#d1424b` with a `#e4555c → #d1424b` gradient on primary buttons, Fraunces for headings, Plus Jakarta Sans for everything else, soft layered shadows, cards that lift on hover. Tokens are CSS variables at the top of `web/app/globals.css`; use them, never hard-coded colours. Keep it formal: it is a school product. No dark mode, glows, neon or decorative animation. Keep spacing even: 4/8/12/16/24/32/48 px steps only.

## Style

- Backend: type hints, small functions, Pydantic bodies, `NOT_FOUND` for access errors, user-facing error messages in plain sentences.
- Frontend: client components with `useLoad()` from `lib/hooks.ts` for data, `useToast()` for confirmations, components from `components/ui.tsx`. Copy is sentence case and says what happens ("Approve and release grade", not "Submit").
