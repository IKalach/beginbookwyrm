"""ST-18 load test against a running server (staging, or local with AI_PROVIDER=gemini).

30 simulated students start a review at the same moment and send 15 answers each. Reports the share of AI turns
that arrived within 5 seconds (target: 95%) and any failed or dropped turns.

    python scripts/load_test.py --base http://localhost:8000 --teacher-email ms.smith@westbrook.k12.fl.us \
        --teacher-password bookwyrm-teacher --students 30 --turns 15

It creates its own class, students and a formative assignment, so it never touches real student records.
Run it against staging, never production.
"""
import argparse
import asyncio
import random
import statistics
import sys
import time

import httpx

ANSWERS = [
    "When he spends a whole hour putting his head into the old man's room really slowly, he calls it wise but it is obsessive.",
    "The sentences get short and repeat, like slowly, very, very slowly, so the reader waits with him and the suspense builds.",
    "The heartbeat grows louder louder louder and the repetition speeds up the pacing until he breaks and confesses.",
    "He keeps insisting he is calm and not mad, but his actions and his panic at the end show he is not reliable.",
    "A sane person would not plan for a week or hear a heart beating under the floor, so his claims fall apart.",
]
PASSAGE = ("TRUE!—nervous—very, very dreadfully nervous I had been and am; but why will you say that I am mad? "
           "The disease had sharpened my senses.\n\nIt took me an hour to place my whole head within the opening so far that I could see him "
           "as he lay upon his bed.\n\nIt grew louder—louder—louder! And still the men chatted pleasantly, and smiled.")


async def setup(c: httpx.AsyncClient, args) -> tuple[str, list[str]]:
    t = (await c.post("/api/auth/login", json={"email": args.teacher_email, "password": args.teacher_password})).json()["token"]
    H = {"Authorization": f"Bearer {t}"}
    k = (await c.post("/api/classes", json={"name": f"Load test {int(time.time())}", "subject": "English", "schedule": "n/a"}, headers=H)).json()
    a = (await c.post(f"/api/classes/{k['id']}/assignments", data={"title": "Load test reading", "text_type": "short story", "text": PASSAGE}, headers=H)).json()
    await c.put(f"/api/assignments/{a['id']}/outcomes", json=[{"text": "Students will explain how the narrator's actions undercut his claims.", "level": "Understand"}], headers=H)
    await c.put(f"/api/assignments/{a['id']}/settings", json={"mode": "formative", "time_limit_min": 60}, headers=H)
    r = await c.post(f"/api/assignments/{a['id']}/publish", headers=H)
    r.raise_for_status()
    toks = []
    for i in range(args.students):
        email = f"load{random.randint(0, 10**9)}@westbrook.k12.fl.us"
        s = (await c.post("/api/auth/student/register", json={"name": f"Load Student {i}", "email": email, "password": "load-test-pass"})).json()["token"]
        await c.post("/api/join", json={"code": k["join_code"]}, headers={"Authorization": f"Bearer {s}"})
        toks.append(s)
    return a["id"], toks


async def student(c: httpx.AsyncClient, aid: str, tok: str, turns: int, lat: list, fails: list):
    H = {"Authorization": f"Bearer {tok}"}
    sid = (await c.post(f"/api/reviews/{aid}/ready", headers=H)).json()["id"]
    await c.post(f"/api/reviews/session/{sid}/start", headers=H)
    for n in range(turns):
        t0 = time.perf_counter()
        try:
            r = await c.post(f"/api/reviews/session/{sid}/turn", json={"text": ANSWERS[n % len(ANSWERS)]}, headers=H)
            ok = r.status_code == 200 and r.json().get("reply")
        except Exception as e:  # timeouts count as failures
            ok, r = False, e
        lat.append(time.perf_counter() - t0)
        if not ok:
            fails.append(str(getattr(r, "text", r))[:200])


async def main(args) -> int:
    async with httpx.AsyncClient(base_url=args.base, timeout=60) as c:
        aid, toks = await setup(c, args)
        lat, fails = [], []
        t0 = time.perf_counter()
        await asyncio.gather(*(student(c, aid, t, args.turns, lat, fails) for t in toks))
        within = sum(l <= 5 for l in lat) / len(lat)
        print(f"{len(toks)} students x {args.turns} turns = {len(lat)} AI turns in {time.perf_counter() - t0:.1f} s")
        print(f"median {statistics.median(lat):.2f} s, p95 {sorted(lat)[int(len(lat) * 0.95) - 1]:.2f} s, within 5 s: {within:.1%} (target 95%)")
        print(f"failed or dropped turns: {len(fails)}")
        return 0 if within >= 0.95 and not fails else 1


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("--base", default="http://localhost:8000")
    p.add_argument("--teacher-email", default="ms.smith@westbrook.k12.fl.us")
    p.add_argument("--teacher-password", default="bookwyrm-teacher")
    p.add_argument("--students", type=int, default=30)
    p.add_argument("--turns", type=int, default=15)
    sys.exit(asyncio.run(main(p.parse_args())))
