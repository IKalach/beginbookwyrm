# Handoff checklist

Work through these in order. Tick each box as you finish it.

## 1. Set up (about 15 minutes)

- [ ] Unzip the project, or clone the repo once it's on GitHub.
- [ ] Open the `bookwyrm` folder in Claude Code. It reads `CLAUDE.md` automatically.
- [ ] Read `docs/STATUS.md`.
- [ ] Get your own Gemini API key from Google AI Studio.
- [ ] Copy `api/.env.example` to `api/.env` and paste the key into `GEMINI_API_KEY=`.
  - Set `JWT_SECRET` to a long random string.
  - Never commit `.env` or share the key.
- [ ] Start the API:
  ```bash
  cd api
  pip install -r requirements.txt
  uvicorn app.main:app --reload --port 8000
  ```
- [ ] Start the web app:
  ```bash
  cd web
  npm install
  npm run dev
  ```
  Open http://localhost:3000.
- [ ] Sign in as Ms. Smith (teacher) and Marcus (student) with the demo buttons and click through both flows.
- [ ] Run the tests: `cd api && pytest -q`. All 27 should pass.

## 2. Must do before the demo

- [ ] **Check Gemini works.** Run `python scripts/gemini_smoke.py` from `api/`.
  - If the model name is rejected, change `GEMINI_CHAT_MODEL` and `GEMINI_SCORING_MODEL` in `.env` to a model your key can use.
- [ ] **Run one full review with the real AI.**
  - Set `AI_PROVIDER=gemini` in `.env` and restart the API.
  - Do a full student review, then grade it as the teacher.
  - Check that questions point to the text, never give answers, and that ratings quote the student's words.
  - If not, tune `TURN_SYSTEM` and `SCORE_SYSTEM` in `api/app/engine/providers.py`.
- [ ] **Try Docker.** `docker compose up --build` has never been run. Fix anything that breaks.
- [ ] **Deploy the online demo.**
  - API on a container host with PostgreSQL (Render, Railway or Fly.io).
  - Web on Vercel with `API_URL` set to the API's address.
  - Put the key and secrets in the host's environment settings, not in files.

## 3. Finish the remaining work

- [ ] **Add tests for ST-04, 05, 06, 07, 08, 11, 14 and 18.**
  - Check each against `docs/course/Bookwyrm_Part3_Verification.docx`.
  - ST-14 is the reading guides by text type.
  - ST-18 is the load test.
- [ ] **EN-2 provider comparison.**
  - Add and blind-score calibration transcripts on the Grader calibration tab.
  - Then run `python scripts/compare_providers.py <model-a> <model-b> mock`.
- [ ] **Match the remaining screens to the design canvas.**
  - Add a standalone Gradebook page with a class switcher.
  - Add the sign-in page's decorative circles and frosted sample-conversation card.
  - Compare `design/screenshots/` and the canvas with the app screen by screen.
- [ ] **Record the demo video** of the real app for the empty demo slide in the presentation.

## 4. Before any real school use (after the course)

- [ ] Add Alembic migrations instead of `create_all`.
- [ ] Rate-limit sign-in and the review endpoint.
- [ ] Rotate `JWT_SECRET`.
- [ ] Restrict the test clock to staging only.
- [ ] Schedule the daily retention job (`POST /privacy/run-retention`).

## Rules that must not break

- `pytest -q` and `npm run build` pass before every commit.
- Tests always use the mock AI, never Gemini.
- Grades count only after teacher approval. Every rating change is audited.
- Names and emails never reach the AI.
- The safety alert path stays as it is.
