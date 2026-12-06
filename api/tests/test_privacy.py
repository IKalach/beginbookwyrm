"""Account deletion needs a parent or guardian and a teacher (US-35): a student can cancel, a teacher can decline."""
from conftest import setup_class_with_student


def test_student_can_cancel_and_teacher_can_decline(api):
    t, k, s, su, a = setup_class_with_student(api)
    body = {"guardian_name": "Rosa Rivera", "guardian_contact": "555-0100", "reason": "Moving schools"}
    first = api.call("POST", "/privacy/deletion-request", s, json=body).json()["request"]
    assert api.call("POST", "/privacy/deletion-request", s, json=body).status_code == 409      # one at a time
    assert api.call("DELETE", "/privacy/deletion-request", s).status_code == 200
    assert api.call("GET", "/privacy/deletion-request", s).json()["request"]["status"] == "cancelled"
    assert api.call("GET", "/teacher/deletion-requests", t).json() == []
    again = api.call("POST", "/privacy/deletion-request", s, json=body).json()["request"]
    assert again["id"] != first["id"]
    r = api.call("POST", f"/teacher/deletion-requests/{again['id']}/decline", t, json={"note": "Guardian wants the account kept."})
    assert r.json()["request"]["status"] == "declined"
    me = api.call("GET", "/privacy/deletion-request", s).json()["request"]
    assert me["status"] == "declined" and me["note"].startswith("Guardian wants")
    assert api.call("GET", "/auth/me", s).status_code == 200


def test_teacher_can_file_and_approve_for_a_student_who_asked_in_person(api):
    t, k, s, su, a = setup_class_with_student(api)
    r = api.call("POST", "/privacy/deletion-request", t, json={"student_id": su["id"], "guardian_name": "Rosa Rivera", "guardian_contact": "rosa@mail.com",
                                                                  "guardian_confirmed": True, "consent_method": "signed form"})
    assert r.status_code == 200 and r.json()["request"]["status"] == "approved"
    assert api.call("GET", "/auth/me", s).status_code in (401, 404)
