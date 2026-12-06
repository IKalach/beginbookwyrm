# Project status and next steps

Last updated December 6, 2026.

## Connecting the real AI and voice (December 6)

- **Voice transcription service.** `engine/transcribe.py` picks the service from `api/.env` only. The default is Gemini Flash-Lite (`GEMINI_TRANSCRIBE_MODEL`), the cheapest option, needing no second account. Deepgram nova-3 is used if `DEEPGRAM_API_KEY` is set, with filler words kept, `[pause]` rebuilt from word timings, and `mip_opt_out=true`. Tests stub both.
- **Key check.** `python scripts/check_ai.py` sends one sample turn to the AI model and one second of silence to the transcriber, and lists the Gemini models the key can use when a model name is wrong. It never prints a key.
- **Checked on a teacher's PC with a real Gemini key (December 6):** the key check passed, a spoken clip came back word for word with "um", "uh, no, wait" and a `[pause]`, a real review got grounded follow-up questions, and AI drafting returned Bloom-tagged outcomes in about 10 s.
- **Fixed after that check:** Gemini invented words for a silent clip, so silence is now caught before any service is called: the browser sends its measured microphone level, the server measures WAV clips itself, and a clip under the threshold returns an empty transcript. (Asking Gemini to report "no speech" alone did not stop it inventing words.) Gutendex didn't answer, so the library now searches gutenberg.org directly (Gutendex is only a fallback) and reads title and author from the text file. Anthologies (a volume of tales) are split by their capitalised story titles, so a teacher can assign one story. The AI said "passage 0"; passages now carry the paragraph number students see. Autocomplete dropped the teacher's topic; the prompt now keeps it. Classes can have no set meeting time.
- **Known:** ST-18 (30 students at once) hits "database is locked" on SQLite on Windows; use PostgreSQL (`docker compose up`) for load.

## New on this branch (December 6): easier assignment building

- **Reading from anywhere.** The builder has three sources: paste text, upload a file (PDF, Word .docx or .txt), or the free library. Pasted text now goes as JSON to `POST /classes/{id}/assignments/text`, because form fields over 1 MB were rejected, so a pasted book used to fail.
- **Timer pauses while the student is away.** Closing the tab or browser, or going to another website, pauses the review timer (`POST /reviews/session/{id}/pause`, sent with `keepalive` on `pagehide`). The review and reader pages check in every 20 s (`/heartbeat`); if check-ins stop for 90 s (a crash or a shut laptop) the clock stands still from the last one. Opening the review or its reading again gives the time back by moving the deadline. Moving between Bookwyrm's own pages keeps it running. State lives in a new `session_clocks` table, so existing databases need no new column.
- **Free library.** Search Project Gutenberg (public-domain books) by title or author, then assign the whole book or one chapter. Teachers can also browse without a title in mind: the library opens on the most read books, and a Genres dropdown (about 30 genres and history topics, with a box to find one) filters by up to eight at once. Several genres are fetched one by one and merged, most read first; search words stay within the picked genres. "Show more books" loads the next page (`engine/library.TOPICS`). Untested against the live service from the build machine (its network blocks gutenberg.org); tested with a stub.
- **AI drafting.** After the reading is saved, the AI can draft outcomes (Bloom's levels, one measurable verb each), a four-level rubric, study terms and checkpoints. The teacher can also draft from the Outcomes step, and every outcome, rubric cell, term and checkpoint has a "Complete with AI" button that finishes what the teacher wrote. Untested with Gemini; tested with the mock.
- **Clearer builder.** Each step opens with what it is for and an example; Bloom levels and weights are explained where they are picked.
- **Small fixes.** Meeting time is picked (days Mon to Sun, start and end time, time zone) instead of typed. Role icons on sign-in and in the sidebar (student with a graduation cap, teacher at a blackboard, a plain person for Other). Status dots and the typing dots are gone.

## New on this branch (December 5)

- **Think-aloud channel** adapted from LearnHarness: a thinking box beside each answer (typed or dictated), self-rated confidence, "I don't know yet", a per-outcome learner model fed back into each question, and question "moves" (raise, narrow, press, clarify) that bracket the edge of the student's understanding. See `docs/THINK_ALOUD.md`.
- **Voice mode (US-26)** pulled in from the stretch list: dictation with word-for-word transcripts (audio never stored), read-aloud of questions. The microphone is always on the answer and thinking boxes (no switch); questions are read aloud only when the student presses the speaker button. Test case ST-35.
- **Original layout kept:** readings keep their line breaks (verse, plays, lists); prose that a file wrapped to a fixed width is joined back into paragraphs (`split_passages`). Readings saved before this keep their old flattened text until re-imported.
- **Paragraph previews:** when a question says "paragraph 3" or "paragraphs 1 and 2", the words are underlined; hovering, focusing or tapping opens a pane with that text and a link to it in the reader (`components/paragraph-refs.tsx`).
- **Review and reader polish:** think-aloud is a reminder to reason in the answer (no separate box); a confidence choice is required before sending; the ready screen shows the full time limit; paragraph previews can be pinned, dragged, or opened in their own window (the reader in focus mode showing just those paragraphs, `?focus=1&only=2`); the reader has a focus mode; study terms open a word-and-definition card; during a review the reader shows the live timer and "Back to my review" (`current_session` on `/reader/{aid}`).
- **Account deletion needs a guardian and the teacher (US-35):** a student's request names a parent or guardian and changes nothing; the student's own teacher confirms with the guardian (phone, email, in person or signed form) and approves or declines on the Overview page. Only approval signs the student out and starts the 30-day purge. Every step is in the audit trail (`deletion_requests` table, new, so no migration needed).
- **Tests renumbered to the Verification document.** The handoff's ST numbers didn't match Section 12; `tests/test_verification.py` now has ST-01 to ST-34 as written, including the previously missing ST-01, 04, 05, 06, 07, 08, 11, 14, 18, 21, 25, 28, 31 and 34. See `docs/VERIFICATION.md`.
- **Gaps the tests exposed, now built:** first-time teacher tutorial with Replay from Help (ST-04), class QR code on the projector and a `/join?code=` link (ST-03, ST-06), the "Other" option with administrator sign-in and the guardian page (ST-01), disconnect and reconnect logging (ST-22), "chapter" text type (ST-07), calibration items checked for ownership and tied to a rubric version (ST-26, ST-29), labels tied to inputs (ST-31), and a fix so an aborted request no longer signs the user out.


## Done and tested

- **Backend** (FastAPI): all features from the Part 2 design.
  - Accounts and sign-in.
  - Classes and join codes.
  - Authoring: PDF or text upload, outcomes with Bloom levels and verb checking, rubric descriptors, checkpoints and study terms, publishing gate.
  - The timed review conversation.
  - Guardrails and the safety path.
  - Scoring with verbatim evidence.
  - Teacher override, approval and audit trail.
  - Gradebook with CSV export: one page across all classes, with search and multi-select filters for classes, assignments, status and type.
  - Heat map.
  - Grader calibration with weighted kappa.
  - Survey.
  - Privacy summary and deletion requests.
- **Tests:** `pytest -q` runs 63 tests against the offline mock model, all passing: every Part 3 test case ST-01 to ST-34 plus ST-35, the think-aloud tests and the authoring tests. Steps that need a person are listed in `docs/VERIFICATION.md`.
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
3. **Manual verification steps** listed in `docs/VERIFICATION.md` (phone QR scan, NVDA and axe-core, contrast, voice in Chrome, Edge and Safari, TLS on the host), and ST-18 against staging with `scripts/load_test.py`.
4. **Voice with a real key.** `GeminiProvider.transcribe` has not been called with a key yet. Record one clip in the review and check the transcript keeps fillers and `[pause]` marks.

## Next tasks, in order

1. **Gemini check** (item 1 above). Tune the system prompts in `engine/providers.py` (`TURN_SYSTEM`, `SCORE_SYSTEM`) if the questions are weak or the JSON is malformed.
2. **EN-2 provider comparison.** Score the calibration transcripts with two configurations: `python scripts/compare_providers.py <model-a> <model-b> mock`. For two vendors, add a second `Provider` subclass.
3. **Compare the remaining screens with the canvas.** The standalone Gradebook page (with class switcher), the sign-in hero and the review header now follow the canvas. Student home, reader and feedback, teacher overview, grading, class page, alerts and audit trail still need a side-by-side check against `design/screenshots/`. The app keeps the sidebar from the classmate's running-app screenshots rather than the canvas top bar.
4. **Manual verification** (item 3 above). The ST-18 load script exists: `python scripts/load_test.py --base <staging-url>`.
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
