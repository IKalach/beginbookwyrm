# Architecture

```
Browser (Next.js 15, port 3000)
   │  /api/* proxied by next.config.mjs (API_URL)
   ▼
FastAPI (port 8000) ── routers ── engine/orchestrator ── engine/providers ──► Gemini (or MockProvider)
   │                                   │ guardrails, redact, verbs, kappa
   ▼
SQLAlchemy 2.0 ── PostgreSQL (Docker, production) / SQLite (local, tests)
```

## Backend modules

| Module | Responsibility |
|---|---|
| `config.py` | Settings from `api/.env` (pydantic-settings), cached by `get_settings()` |
| `db.py` | Engine, `SessionLocal`, `get_db` dependency |
| `models.py` | All tables (listed below) |
| `security.py` | School-email rule, password rules (12 characters for teachers, 8 for students), bcrypt hashing, JWT |
| `deps.py` | `current_user` (JWT, server-side `AuthSession`, 30-minute idle expiry), role guards, `own_class`, `NOT_FOUND` |
| `clock.py` | App clock that tests can move (`advance`, `reset`) |
| `seed.py` | Demo class: Ms. Smith, three students, "The Tell-Tale Heart" with outcomes, terms and checkpoints |
| `routers/auth.py` | Register, login with lockout (5 failures, 15 minutes), logout, me |
| `routers/classes.py` | Classes, join codes (no 0/O/1/I), roster and accommodations |
| `routers/assignments.py` | Upload (PDF or text, 20 MB), outcomes, rubric, reader setup, publish gate, templates, extensions, guides |
| `routers/student.py` | Reader and Ready gate, review session lifecycle, events, submit, feedback, survey, student overview |
| `routers/teacher.py` | Session list, transcript review, rating override, approval, reset, manual ratings, alerts, gradebook and CSV, heat map, audit, survey results, teacher overview |
| `routers/quality.py` | Calibration (blind raters, engine run, kappa report), privacy (summary, deletion, retention), dev clock |

## The assessment engine (`app/engine`)

- **`orchestrator.py`** runs the review:
  - `opening_question()` is generated at Ready and revealed at Start.
  - `start()` sets the deadline to the time limit times the student's extended-time factor.
  - `student_turn()`:
    1. Enforces the deadline with a 30-second grace period.
    2. Saves the student's answer before calling the model (autosave).
    3. Runs the safety path.
    4. Makes one provider call, with a fallback question if the provider fails.
    5. Records integrity events.
    6. Updates outcome coverage (`not_probed`, `probing`, `sufficient`) and moves to the next outcome.
    7. Guards the output and saves the AI turn with flags.
  - `can_submit()` is true when time is up or every outcome has been probed.
  - `score()` keeps only verbatim quotes (at most three). No quote, or low model confidence, sets `needs_review`.
  - `overall()` computes the weighted average and letter.
- **`learner_model.py`** keeps, per outcome, what the student reasons from, where their reasoning ran out, possible misconceptions, gaps they named and their self-rated confidence. It is merged after every on-topic turn, sent back to the model with the next turn, and shown to the teacher. It never sets a level. See `docs/THINK_ALOUD.md`.
- **`providers.py`**:
  - `Provider` interface with `turn(payload)`, `score(payload)` and `transcribe(audio, mime)` (word-for-word, fillers and pauses kept).
  - `GeminiProvider` (google-genai SDK, JSON responses; temperature 0.4 for turns, 0.0 for scoring).
  - `MockProvider` (deterministic, used by tests and offline demos).
  - `get_provider()` picks one from `AI_PROVIDER`.
- **`guardrails.py`** classifies each answer as `safety`, `manipulation`, `answer_request`, `off_topic` or `on_topic`. `SAFE_REPLY` holds the crisis-resource text.
- **`redact.py`** strips emails, phone numbers and the student's name parts before any prompt leaves the server. Prompts are logged (redacted) in `PromptLog`.
- **`verbs.py`** holds the Bloom levels, measurable and vague verbs, default rubric descriptors and the reading guides by text type.
- **`kappa.py`** computes quadratic weighted kappa for calibration.

## Review session states

`ready` (question generated, hidden) → `active` (timer running) → `submitted` → `scored` → `approved`.

- Formative reviews release feedback at `scored`. Summative reviews need `approved`.
- `alternative` is used when the student has the non-AI option.

## Tables

`users`, `classes`, `enrollments`, `assignments`, `passages`, `study_terms`, `checkpoints`, `checkpoint_progress`, `outcomes` (versioned by `group_id` and `version`), `descriptors`, `extensions`, `review_sessions` (with `learner_model`), `turns` (with `thinking`, `confidence`, `dont_know`, `input_mode`), `voice_clips` (transcripts only), `integrity_events`, `safety_alerts`, `ratings`, `approvals`, `audit_log`, `prompt_log`, `calibration_items`, `survey_responses`, `rubric_templates`, `auth_sessions`.

## Frontend

- `components/shell.tsx`:
  - `AuthProvider` keeps the user and token (`localStorage` key `bw_token`).
  - `Shell` is the role-guarded layout: sidebar, breadcrumbs, alert badge, Ctrl+K command palette.
- `components/ui.tsx` is the UI kit: Card, Button, Field, Seg, Tabs, Switch, Checkbox, Modal, Toast, Ring, Counter, Badge, StatusBadge, Level, Skeleton, Empty, PageHead and the Wyrm logo.
- `lib/api.ts` is the fetch wrapper. A 401 response clears the token and returns to sign-in.
- `lib/hooks.ts` has `useLoad(path)`.
- Pages:

| Route | Screen |
|---|---|
| `/` | Sign in and register (Student, Teacher, Parent or other) |
| `/teacher` | Overview |
| `/teacher/classes`, `/teacher/classes/[id]` | Class list; class page (assignments, roster, gradebook, settings) |
| `/teacher/build/[id]` | Assignment builder; `new?class=` creates a new one |
| `/teacher/assignments/[id]` | Submissions, heat map, calibration, survey |
| `/teacher/reviews/[sid]` | Transcript, ratings, override, approve |
| `/teacher/alerts`, `/teacher/audit` | Safety alerts; audit trail |
| `/student`, `/student/read/[aid]` | Home and join; reader |
| `/student/review/[sid]`, `/student/feedback[/sid]` | Review conversation; feedback |
| `/privacy` | Plain-language data summary and deletion request |
