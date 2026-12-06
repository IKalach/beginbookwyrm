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
