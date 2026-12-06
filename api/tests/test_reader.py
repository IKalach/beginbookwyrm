"""The ready screen shows the full time limit, and the reader shows a review that is already open."""
from conftest import setup_class_with_student


def test_ready_screen_shows_the_time_limit_and_reader_shows_the_open_review(api):
    t, k, s, su, a = setup_class_with_student(api)
    api.read_all(s, a["id"])
    assert api.call("GET", f"/reader/{a['id']}", s).json()["current_session"] is None
    sess = api.call("POST", f"/reviews/{a['id']}/ready", s).json()
    assert sess["remaining_seconds"] is None and sess["time_limit_seconds"] == a["time_limit_min"] * 60   # not 0:00 before Start
    rd = api.call("GET", f"/reader/{a['id']}", s).json()["current_session"]
    assert rd["id"] == sess["id"] and rd["status"] == "ready"
    api.call("POST", f"/reviews/session/{sess['id']}/start", s)
    rd = api.call("GET", f"/reader/{a['id']}", s).json()["current_session"]
    assert rd["status"] == "active" and 0 < rd["remaining_seconds"] <= a["time_limit_min"] * 60 and rd["total_seconds"]


def test_timer_pauses_while_the_student_is_away_from_bookwyrm(api):
    """Closing the tab or leaving the site stops the clock; coming back gives the time back."""
    from app import clock
    t, k, s, su, a = setup_class_with_student(api)
    api.read_all(s, a["id"])
    sid = api.call("POST", f"/reviews/{a['id']}/ready", s).json()["id"]
    full = api.call("POST", f"/reviews/session/{sid}/start", s).json()["remaining_seconds"]

    clock.advance(seconds=60)
    paused = api.call("POST", f"/reviews/session/{sid}/pause", s).json()   # the page is closing
    assert paused["paused"] and paused["remaining_seconds"] == full - 60
    clock.advance(minutes=8)                                              # away from Bookwyrm
    back = api.call("GET", f"/reviews/session/{sid}", s).json()           # opening the review again resumes it
    assert back["remaining_seconds"] == full - 60 and not back["paused"]
    assert back["total_seconds"] == a["time_limit_min"] * 60              # the ring still measures against the full time

    # no goodbye (crash, shut laptop): after the check-ins stop, the clock stands still from the last one
    clock.advance(seconds=20)
    api.call("POST", f"/reviews/session/{sid}/heartbeat", s)
    clock.advance(minutes=5)
    back = api.call("POST", f"/reviews/session/{sid}/heartbeat", s).json()
    assert back["remaining_seconds"] == full - 80

    # moving to the reading inside Bookwyrm keeps the clock running
    clock.advance(seconds=30)
    rd = api.call("GET", f"/reader/{a['id']}", s).json()["current_session"]
    assert rd["remaining_seconds"] == full - 110
    r = api.call("POST", f"/reviews/session/{sid}/turn", s, json={"text": "He says he is calm because he planned it.", "confidence": 50})
    assert r.status_code == 200, r.text
