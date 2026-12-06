# API reference

Base URL: `http://localhost:8000/api`. Every route except sign-in, registration, health and the privacy summary needs `Authorization: Bearer <token>` from `POST /auth/login`.

Interactive docs with request and response shapes run at http://localhost:8000/docs while the API is up. The full machine-readable spec is `docs/openapi.json`.

Records a user may not see return **404**, never 403, so the response never confirms that a record exists (ST-29).

## Accounts and sign-in

| Method | Path | What it does |
|---|---|---|
| GET | `/auth/roles` | Roles |
| POST | `/auth/teacher/register` | Register Teacher |
| POST | `/auth/student/register` | Register Student |
| POST | `/auth/login` | Login |
| POST | `/auth/logout` | Logout |
| GET | `/auth/me` | Me |
| POST | `/auth/me/tutorial` | Tutorial |
| GET | `/auth/password-rules` | Rules |

## Classes and roster

| Method | Path | What it does |
|---|---|---|
| GET | `/classes` | List Classes |
| POST | `/classes` | Create Class |
| GET | `/classes/{class_id}` | Get Class |
| PATCH | `/classes/{class_id}` | Edit Class |
| POST | `/classes/{class_id}/code` | Regenerate |
| GET | `/classes/{class_id}/roster` | Roster |
| PATCH | `/classes/{class_id}/roster/{student_id}` | Accommodations |
| DELETE | `/classes/{class_id}/roster/{student_id}` | Remove Student |
| GET | `/join/help` | Join Help |
| POST | `/join` | Join |

## Authoring: readings, outcomes, rubric, reader setup, publishing

| Method | Path | What it does |
|---|---|---|
| POST | `/classes/{class_id}/assignments` | Create Assignment (file upload: PDF, Word or .txt; or a short `text` form field) |
| POST | `/classes/{class_id}/assignments/text` | Create from pasted text or a library book (JSON, no 1 MB form limit) |
| GET | `/library/search?q=&topic=` | Search Project Gutenberg, optionally within up to eight genres (teachers only; copyrighted books left out) |
| GET | `/library/topics` | The genres a teacher can filter by (id, label and group) |
| GET | `/library/browse?topic=&topic=&page=` | Books in up to eight genres, merged and most downloaded first (`popular` is the whole catalogue) |
| GET | `/library/books/{book_id}` | A Gutenberg book's text without the licence header and footer, with chapter offsets |
| POST | `/assignments/{aid}/ai/draft` | AI draft of outcomes, rubric, terms and checkpoints (`apply: true` saves it) |
| POST | `/assignments/{aid}/ai/complete` | AI completes one field: `outcome`, `descriptor`, `term` or `checkpoint` |
| GET | `/classes/{class_id}/assignments` | List Assignments |
| GET | `/assignments/{aid}` | Get Assignment |
| PUT | `/assignments/{aid}/settings` | Settings |
| POST | `/outcomes/check` | Outcome Check |
| PUT | `/assignments/{aid}/outcomes` | Save Outcomes |
| PUT | `/assignments/{aid}/rubric` | Save Rubric |
| PUT | `/assignments/{aid}/reader` | Reader Setup |
| POST | `/assignments/{aid}/publish` | Publish |
| POST | `/assignments/{aid}/template` | Save Template |
| GET | `/templates` | Templates |
| POST | `/assignments/{aid}/apply-template/{tid}` | Apply Template |
| GET | `/assignments/{aid}/search` | Search |
| POST | `/assignments/{aid}/extensions` | Extension |
| GET | `/guides/{text_type}` | Guide |
| GET | `/meta` | Meta |

## Student: reader, review conversation, feedback, survey

| Method | Path | What it does |
|---|---|---|
| GET | `/reader/{aid}` | Reader |
| POST | `/reader/{aid}/checkpoints/{cid}` | Checkpoint |
| POST | `/reviews/{aid}/ready` | Ready |
| GET | `/reviews/session/{sid}` | Get Session |
| POST | `/reviews/session/{sid}/start` | Start |
| POST | `/reviews/session/{sid}/pause` | The review page is closing: pause the timer until the student is back |
| POST | `/reviews/session/{sid}/heartbeat` | The review or reader page is open; resumes a paused timer and returns the time left |
| POST | `/reviews/session/{sid}/turn` | Send one answer. Body: `text`, optional `thinking` (think-aloud), `confidence` (0-100), `dont_know`, `input_mode` (typed, voice, mixed), `typed_seconds` |
| POST | `/reviews/session/{sid}/transcribe` | Multipart `audio` clip (WebM, OGG, MP4, WAV; 3 min, 8 MB), `field` (answer or thinking), `seconds`. Returns a word-for-word transcript for the student to confirm. The audio is not stored |
| POST | `/reviews/session/{sid}/event` | Event |
| POST | `/reviews/session/{sid}/submit` | Submit |
| POST | `/surveys/{aid}` | Survey |
| GET | `/feedback/{sid}` | Feedback |
| GET | `/student/overview` | Student Overview |

## Teacher: review, override, approval, gradebook, heat map, alerts, audit

| Method | Path | What it does |
|---|---|---|
| GET | `/assignments/{aid}/sessions` | Sessions |
| GET | `/reviews/session/{sid}/teacher` | Review |
| PATCH | `/ratings/{rid}` | Override |
| POST | `/reviews/session/{sid}/approve` | Approve |
| POST | `/reviews/session/{sid}/reset` | Reset |
| POST | `/reviews/session/{sid}/manual-ratings` | Manual |
| GET | `/alerts` | Alerts |
| POST | `/alerts/{alert_id}/ack` | Ack |
| GET | `/classes/{class_id}/gradebook` | Gradebook |
| GET | `/classes/{class_id}/gradebook.csv` | Gradebook Csv |
| GET | `/gradebook` | Gradebook across all the teacher's classes. `q` searches student, assignment and class names; `class_id`, `assignment_id`, `status` (not_started, in_progress, needs_review, approved, practice_done) and `mode` can each repeat. Returns `rows`, `total` and `options` (classes, assignments and statuses with row counts) |
| GET | `/gradebook.csv` | The same rows as `/gradebook` with the same filters, plus a Class column |
| GET | `/assignments/{aid}/heatmap` | Heatmap |
| GET | `/audit` | Audit |
| GET | `/assignments/{aid}/survey-results` | Survey Results |
| GET | `/teacher/overview` | Teacher Overview |

## Calibration, privacy, retention and dev helpers

| Method | Path | What it does |
|---|---|---|
| POST | `/assignments/{aid}/calibration/items` | Add Items |
| GET | `/assignments/{aid}/calibration/items` | List Items |
| PUT | `/calibration/items/{iid}` | Score Item |
| POST | `/assignments/{aid}/calibration/run-engine` | Run Engine |
| GET | `/assignments/{aid}/calibration/report` | Calibration Report |
| POST | `/privacy/deletion-request` | Deletion Request |
| POST | `/privacy/run-retention` | Run Retention |
| GET | `/privacy/summary` | Privacy Summary |
| POST | `/dev/clock` | Dev Clock |

## Health

| Method | Path | What it does |
|---|---|---|
| GET | `/health` | Health |
