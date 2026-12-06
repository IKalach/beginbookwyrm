# Project status and next steps

Last updated December 4, 2026.

## Done and tested

- **Backend** (FastAPI): all features from the Part 2 design.
  - Accounts and sign-in.
  - Classes and join codes.
  - Authoring: PDF or text upload, outcomes with Bloom levels and verb checking, rubric descriptors, checkpoints and study terms, publishing gate.
  - The timed review conversation.
  - Guardrails and the safety path.
  - Scoring with verbatim evidence.
  - Teacher override, approval and audit trail.
  - Gradebook with CSV export.
  - Heat map.
  - Grader calibration with weighted kappa.
  - Survey.
  - Privacy summary and deletion requests.
- **Tests:** `pytest -q` runs 27 tests against the offline mock model, all passing. They cover ST-01, 02, 03, 09, 10, 12, 13, 15, 16, 17, 19, 20, 21 (30-prompt red-team suite, at least 29 blocked), 22, 23, 24, 25, 26, 27, 28, 29, 30, 31, 32, 33 and 34, plus retention.
- **Frontend** (Next.js): every teacher and student screen is wired to the real API.
  - Sign-in.
  - Teacher overview, classes, class page (assignments, roster with accommodations, gradebook, settings), the five-step assignment builder, assignment page (submissions, heat map, calibration, survey), grading review, safety alerts and audit trail.
  - Student home with class join, reader with checkpoints and read-aloud, review conversation with timer, paste blocking and tab-switch logging, feedback, survey.
  - Privacy page.
  - The app is styled to the approved design: tokens, fonts, buttons, cards and effects.
- **Design:** the approved Claude Design canvas has 11 screens plus one combined, clickable "Website" board. Files are in `design/`.

## Not verified yet

1. **Gemini with a real key.** The `GeminiProvider` has never been called with a key, and `gemini-3.5-flash` is an unconfirmed default model name.
   - Put the key in `api/.env`, then run `python scripts/gemini_smoke.py`. If the model name is rejected, change `GEMINI_CHAT_MODEL` and `GEMINI_SCORING_MODEL` in `.env`.
   - Then run one full review through the UI with `AI_PROVIDER=gemini` and read the questions and ratings critically.
2. **Docker Compose.** `docker-compose.yml` and both Dockerfiles were written but never run. Try `docker compose up --build`.
3. **Test cases without an automated test:** ST-04, 05, 06, 07, 08, 11, 14 and 18.
   - Check each against `docs/course/Bookwyrm_Part3_Verification.docx` and add a `test_stNN_*` test, or a manual test script for UI-only cases.
   - ST-14 is reading guides by text type: `GET /guides/{text_type}` exists but has no test.
   - ST-18 is the load test.

## Next tasks, in order

1. **Gemini check** (item 1 above). Tune the system prompts in `engine/providers.py` (`TURN_SYSTEM`, `SCORE_SYSTEM`) if the questions are weak or the JSON is malformed.
2. **EN-2 provider comparison.** Score the calibration transcripts with two configurations: `python scripts/compare_providers.py <model-a> <model-b> mock`. For two vendors, add a second `Provider` subclass.
3. **Match screen layouts to the canvas where they differ.** The app has a Gradebook tab on the class page; the canvas also has a standalone Gradebook page with a class switcher. The sign-in hero in the canvas has decorative circles and a frosted sample-conversation card. Compare `design/screenshots/` with the running app screen by screen.
4. **Remaining tests** (item 3 above), including a load-test script for ST-18 (`locust` or a small asyncio client against `/reviews/session/{id}/turn`).
5. **Deploy the online demo.**
   - API: a container host with managed PostgreSQL.
   - Web: Vercel.
   - Secrets go in the host's environment settings. See the README.
6. **Before any real school use:**
   - Add Alembic migrations.
   - Rate-limit `/auth/login` and `/turn`.
   - Rotate `JWT_SECRET`.
   - Move the test clock behind an admin role.
   - Add a scheduled job for `POST /privacy/run-retention`.

## Decisions already made (keep them)

- **Gemini** is the model, through the provider adapter, because the team has a paid key. Paid terms don't allow training on customer data, which the Part 2 privacy section requires.
- **Students never see outcomes or the rubric** before or during a review.
- **Formative reviews** release feedback at once and never count. **Summative reviews** need teacher approval and allow one attempt by default.
- **Letter cutoffs** are in `orchestrator.LETTERS`. The weighted average is over the outcome weights.
- **Integrity signals** (paste blocked, tab switch, fast long answer, answer request, manipulation, off-topic) are shown to the teacher for context only.
