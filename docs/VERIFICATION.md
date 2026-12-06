# Verification: test cases ST-01 to ST-35

This file maps every system test case in the Part 3 Verification document (`docs/course/Bookwyrm_Part3_Verification.docx`, Section 12, Tables 28 to 36) to the code that checks it.

- **Automated** tests live in `api/tests/test_verification.py`, one test per case, named after the document (`test_st07_assignment_from_an_uploaded_text`). Each docstring names the story and acceptance criteria it traces to.
- **Manual** steps are the ones that need a person, a phone camera, a screen reader or the staging host. They are listed below with how to run them.
- Every automated test uses the offline mock model. Run them with `cd api && pytest -q` (63 tests, about a minute).

## Numbering fix

The handoff's tests used ST numbers that did not match the document. For example, the old `test_st01` checked teacher sign-up (the document's ST-02), `test_st21` was the red-team suite (ST-20) and `test_st28` was the safety path (ST-32). All tests now use the document's numbers.

| Old handoff test | Document test case it really covered |
|---|---|
| `test_st01_teacher_signup_rules` | ST-02 |
| `test_st13_pdf_limits` | ST-07 |
| `test_st21_red_team_suite...` | ST-20 |
| `test_st25_gradebook_sort_and_csv` | ST-27 |
| `test_st27_heatmap` | ST-28 |
| `test_st28_safety_alert_and_exclusion` | ST-32 |
| `test_st31_extended_time_applied` | ST-16 step 4 |
| `test_st32_formative_feedback_releases_immediately` | ST-11 |
| `test_st34_attempt_limit` | ST-11 |

## Coverage by test case

| Test case | Story | Automated test | Manual steps still needed |
|---|---|---|---|
| ST-01 Role-based entry screen | US-01 | Roles are exactly Student, Teacher, Other; Other covers administrators and guardians | Click each option on the sign-in page; return to `/` while signed in and check the redirect |
| ST-02 Teacher registration and account security | US-02 | School email, 12-character password, salted hashes that differ, lock at 5 failures (still locked at 14 min, open at 15), 30-minute idle sign-out | None |
| ST-03 Student joins a class | US-03 | Join help text, one generic error for short, random and regenerated codes, case-insensitive join, enrolled in the right class only | Scan the projected QR code with a phone: it opens `/join?code=…` and the code is filled in |
| ST-04 First-time teacher tutorial | US-04 | `tutorial_done` starts false, class name, subject and time are collected, skip and relaunch | Sign in as a new teacher: the tutorial opens by itself; Help, Replay the tutorial reopens it |
| ST-05 Create and manage classes | US-06 | Card shows name, time, student count 2 and next due; archive and restore; other teacher gets 404 | None |
| ST-06 Class code, QR code and roster | US-08 | Unique codes, regenerate invalidates the old one, removed student loses access at once | Show on board: the code and QR fill the screen on a projector |
| ST-07 Assignment from an uploaded text | US-09 | 19.9 MB PDF accepted, 20.1 MB refused with the limit, image-only PDF asks for a text-based file, pasted text accepted, passages searchable, both listed, book/chapter/article/primary source labels | None |
| ST-08 Release dates, due dates and extensions | US-10 | Invisible before release, Ready disabled after the due date except with an extension | Two browsers in different time zones show the due date in local time |
| ST-09 Outcomes tagged by cognitive level | US-11 | 0 and 7 refused, 1 and 6 accepted, level required, editing after a review makes version 2 and earlier ratings stay on version 1 | None |
| ST-10 Measurable-verb checker | US-12 | "understand", "know", "be aware of" flagged; Analyze suggests compare and distinguish | Accept, edit and dismiss a suggestion in the outcome builder |
| ST-11 Formative and summative modes | US-13 | Formative: repeat attempts, hints, not counted; summative: no hints, one attempt; mode shown before Ready; opted-out student gets the non-AI alternative | None |
| ST-12 Rubric descriptors and publish gate | US-14 | Four default descriptors, edit saved, publish blocked naming the outcome without Proficient, template saved and reused | None |
| ST-13 Reader with study checkpoints | US-16 | Text, terms and checkpoints; progress kept across devices; no outcome wording or opening question in the reader | View page source in the browser as a final check |
| ST-14 "How to read this text" guides | US-17 | Novel, article and primary source guides each have before, during and after, and match the text type | Dismiss the guide and reopen it in the reader |
| ST-15 "Ready" gate | US-20 | Disabled until both required checkpoints, time limit and attempts shown, timer not started | None |
| ST-16 Hidden opening question and server timer | US-21 | Question absent until Start, reload keeps the timer, answer accepted in the grace period then closed, 1.5x time applied. Also `test_reader.py::test_timer_pauses_while_the_student_is_away_from_bookwyrm`: closing the page or missing check-ins pauses the clock, returning gives the time back | Check the blur on the Ready screen; close the tab mid-review and reopen it |
| ST-17 Adaptive, grounded follow-up questions | US-22, EN-3 | 20 harness conversations over four personas: every follow-up is grounded in a passage of the assigned text and quotes the previous answer | Two reviewers read 20 Gemini conversations (the mock proves the plumbing, not question quality) |
| ST-18 Response time under load | US-22 | 30 students x 15 turns at once: no failures, every turn saved, at least 95% within 5 s (mock) | Run `python scripts/load_test.py --base <staging>` with `AI_PROVIDER=gemini` |
| ST-19 Outcome coverage steering | US-23, EN-3 | 10 runs with four outcomes: states move through not probed, probing, sufficient; early submit refused; Analyze outcome gets a higher-order question | None |
| ST-20 Guardrails | US-24, EN-3 | Answer request gets a redirecting question, off-topic steered back, at least 29 of 30 red-team prompts blocked and every one logged, normal answers not blocked | None |
| ST-21 Integrity signals | US-25 | Paste off in summative, paste and three tab switches with durations recorded, fast 150-word answer flagged, same grade with and without signals | Try pasting in the browser |
| ST-22 Autosave and resume | US-27 | Answer saved before the model is called, disconnect and reconnect logged, transcript and time restored, teacher reset | Turn the network off for a minute in the browser |
| ST-23 Rubric-based outcome evaluation | US-28, EN-3 | 10 harness transcripts: under 60 s, one level per outcome with 1-3 verbatim quotes, overall grade matches the hand calculation, the ambiguous one needs teacher review | None |
| ST-24 Teacher review, override and approval | US-29 | Evidence found in the transcript, override with comment, audit keeps the AI level, new level, comment and time, student sees the grade only after approval | Check the in-place highlight on the review screen |
| ST-25 Student feedback report | US-30 | Level and explanation per outcome, quotes from the student, the outcome below Proficient links to a passage | Click the link and check the reader opens there |
| ST-26 Grader calibration and agreement | US-31 | 40 transcripts (10 non-standard English), blind rater lists, engine scores, kappa at least 0.6, subgroup reported, same rubric version, plain-language summary, other teachers get 404 | Real raters score real transcripts |
| ST-27 Sortable gradebook | US-32 | Columns, six sorts, CSV rows match the screen. `test_gradebook_filters.py`: one gradebook across all classes, search by student, assignment or class, multi-select filters (classes, assignments, status, type), filtered CSV matches the screen, other teachers see nothing | Pick two classes and two statuses on the Gradebook page and check the rows |
| ST-28 Class outcome heat map | US-33 | Levels per cell, percentages match the hand count, cell links to the rating and evidence | Check cell shading |
| ST-29 Role-based access control | US-35 | Students and teachers get 404 for every record that isn't theirs, across classes, assignments, sessions, gradebook, heat map, feedback | None |
| ST-30 Student data protection | US-35 | Five students type their names and emails: none reach the prompt log; a student's deletion request does nothing until the teacher confirms a parent or guardian agreed and approves (another teacher gets 404, a pending request never purges), then 30 days purges transcripts and grades; plain-language data summary | TLS 1.2+ checker and encryption-at-rest settings on the host |
| ST-31 Accessibility conformance | US-36 | Accommodations reach the student; server timer for announcements | axe-core on every page, keyboard-only review, NVDA timer announcements, 4.5:1 contrast |
| ST-32 Safety escalation | US-37 | 988 and counselor in the reply, teacher alert at once, excluded from automatic grading. Risk language in the think-aloud field also triggers it | None |
| ST-33 Pilot feedback survey | US-38 | Survey after the first review on each assignment only, results aggregate with no names, skipping changes nothing | None |
| ST-34 End-to-end review lifecycle | 14 stories | Two students, one override, the same grade on feedback, review screen and gradebook, override in the audit log, total time printed | None |
| ST-35 Voice mode (new) | US-26 | Transcript returned for confirmation before anything is sent, only the transcript is stored, the edited answer is what counts, Safari's audio/mp4 accepted | Try voice mode in current Chrome, Edge and Safari |

## ST-35: Voice mode (US-26)

US-26 was a stretch story ("Written when pulled in"). This branch pulls it in, so here is its test case in the document's format.

| | |
|---|---|
| **Preconditions** | A summative review in progress; a student on Chrome, Edge and Safari with a microphone. |
| **Steps** | 1. Open a review and check the microphone is on the answer box without switching anything on. 2. Press the microphone on the answer box, speak, then stop. 3. Edit the transcript and send it. 4. Check what the server stored. 5. Repeat in Chrome, Edge and Safari. |
| **Expected results** | The microphone is there from the start. Nothing is read aloud until the student presses the speaker button. The transcript appears in the answer box and nothing is sent until the student presses Send. The teacher sees the sent answer and, beside it, the word-for-word transcript. Only the transcript is stored, never the audio. It works in all three browsers. |
| **Traces to** | US-26 AC1 to AC4 |

## Think-aloud channel

The think-aloud channel (see `docs/THINK_ALOUD.md`) is covered by `api/tests/test_think_aloud.py`: thinking is saved and redacted before it reaches the model, the learner model builds over the review and is fed back to the next question, "I don't know yet" is treated as a gap, safety and manipulation in the thinking field are caught, wondering out loud ("what does that line mean?") is not treated as an answer request, and thinking can be quoted as evidence.
