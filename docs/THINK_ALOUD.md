# Think-aloud, the learner model and voice

Bookwyrm's Socratic review now captures how a student reasons, not only their final answer. The approach is adapted from [LearnHarness](https://github.com/amosblomqvist/learnharness), an open-source learning agent. We took its ideas, not its code: LearnHarness is AGPL-3.0, and nothing here is copied from it.

## Ideas we adapted

| LearnHarness idea | What it means there | How Bookwyrm uses it |
|---|---|---|
| Thinking fields | Every question has a separate box where the learner thinks out loud, typed or dictated. The agent treats it as its primary evidence. | Students think out loud **in their answer**: a **Think out loud as you answer** reminder (brain icon) sits above the one answer box and asks them to say everything that comes to mind. The answer, typed or dictated, is redacted and read by the AI as the main evidence of reasoning. The API still accepts a separate `thinking` field, and older turns that have one still show it. |
| Read transcribed speech leniently | Thinking is often dictated, so a garbled word is a slipped recognition, not a slipped concept. | The turn and scoring prompts say the same. |
| Confidence | The learner rates how sure they are. A confident miss may be a misconception; a hesitant hit may be fragile. | A four-step **How sure are you?** picker (Guessing, Unsure, Fairly sure, Sure, stored as 25/50/75/95). It never changes a level. |
| "I don't know" | Declining to guess is a genuine gap, not a wrong answer. | An **I don't know yet** button. The AI responds with a smaller, concrete question about one line, and the gap is recorded. |
| Probing: bracket the learner's edge | Like a binary search: find what the learner can reason from (floor) and where their reasoning runs out (ceiling). Jump up after strong reasoning; narrow after a miss. | Each AI question now has a **move**: raise, narrow, press (for evidence) or clarify. Coverage is "sufficient" once the AI knows where understanding ends, not only when the student is right. The teacher sees the move under each question. |
| A model of the learner's understanding | What they reason from, how they connect ideas, where reasoning ran out. Updated on every answer. | The **learner model**: per outcome, what the student reasons from, where reasoning ran out, possible misconceptions, gaps they named, and their confidence over time. It is fed back into the next question and shown to the teacher under "How they reasoned". |

## Rules this keeps

- **Names never reach the AI.** Thinking goes through `engine/redact.py` like answers. Voice clips can't be redacted before transcription, so the student is reminded not to say names, and the audio is never stored.
- **The AI never decides a grade.** The learner model, confidence and "I don't know" are context. Levels still rest on 1 to 3 verbatim quotes, which may now come from the thinking field.
- **Safety path.** Risk language in the thinking field triggers the same alert, 988 message and grading exclusion as in an answer.
- **Guardrails.** Manipulation in the thinking field is blocked. Answer-request and off-topic checks only look at the answer, so wondering "what does that line mean?" while thinking is not treated as asking for the answer.
- **Integrity signals.** Dictated answers are fast by nature, so they never trip the fast-long-answer signal.

## Voice (US-26)

- **Voice** needs no switch: the answer box always has a microphone when the school allows voice. Questions are read aloud with the browser's own voice (nothing leaves the device): only when the student presses the speaker button next to it. A level meter skips clips with no speech; it is skipped if the browser can't run it, and the server then measures WAV clips itself.
- **Dictation**: the browser records a clip (`MediaRecorder`: WebM in Chrome and Edge, MP4 in Safari) and sends it to `POST /reviews/session/{id}/transcribe`. The server asks the provider for a word-for-word transcript that keeps fillers, restarts and `[pause]` marks, which show where the student hesitated. The transcript lands in the box for the student to check and edit; nothing is sent until they press Send.
- **What is stored**: the transcript (`voice_clips` table) attached to the turn it was sent with, so the teacher can compare what was said with what was sent. Never the audio.
- **Limits**: 3 minutes and 8 MB per clip (`MAX_VOICE_SECONDS`, `MAX_VOICE_MB`). Turn voice off for a whole school with `VOICE_INPUT_ENABLED=false`.
- **Service**: chosen only in `api/.env` (`TRANSCRIBER`, see `api/app/engine/transcribe.py`). Default: Gemini Flash-Lite (`GEMINI_TRANSCRIBE_MODEL`), told to keep fillers, restarts and `[pause]`. Optional: Deepgram nova-3 with `filler_words=true` and `mip_opt_out=true`; Bookwyrm rebuilds `[pause]` from its word timings (`PAUSE_SECONDS`). The mock returns a fixed transcript for tests. Students never pick a service.

## Where the code is

| Part | File |
|---|---|
| Learner model and moves | `api/app/engine/learner_model.py` |
| Prompts (turn, score, transcribe) and the mock | `api/app/engine/providers.py` |
| Turn handling, redaction, safety on thinking | `api/app/engine/orchestrator.py`, `api/app/engine/guardrails.py` |
| Transcribe endpoint, turn fields | `api/app/routers/student.py` |
| Teacher view of the thought trace | `api/app/routers/teacher.py`, `web/app/teacher/reviews/[sid]/page.tsx` |
| Composer, dictation, confidence, read-aloud | `web/components/think-aloud.tsx`, `web/app/student/review/[sid]/page.tsx` |
| Tests | `api/tests/test_think_aloud.py`, `test_st35_voice_mode` |
