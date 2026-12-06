"""US-32 / ST-27 extension: one gradebook across every class a teacher owns, with search and multi-select filters."""
from conftest import finish_review, setup_class_with_student


def two_classes(api):
    t, k, s, su, a = setup_class_with_student(api, mode="summative")
    k2 = api.klass(t, "History 11, Period 4")
    s2, _ = api.student("Ben Adams")
    assert api.join(s2, k2["join_code"]).status_code == 200
    a2 = api.assignment(t, k2["id"], mode="formative")
    sid = finish_review(api, s, a["id"])
    return t, k, k2, a, a2, sid


def test_gradebook_spans_classes_and_lists_filter_options(api):
    t, k, k2, a, a2, _ = two_classes(api)
    g = api.call("GET", "/gradebook", t).json()
    assert {r["class"] for r in g["rows"]} == {k["name"], k2["name"]} and g["total"] == len(g["rows"]) == 2
    assert {c["name"]: c["rows"] for c in g["options"]["classes"]} == {k["name"]: 1, k2["name"]: 1}
    assert {x["id"] for x in g["options"]["assignments"]} == {a["id"], a2["id"]}
    # a new class shows up as a filter right away, even before it has any work
    k3 = api.klass(t, "English 9, Period 1")
    names = [c["name"] for c in api.call("GET", "/gradebook", t).json()["options"]["classes"]]
    assert k3["name"] in names and len(names) == 3


def test_gradebook_search_and_multi_select_filters(api):
    t, k, k2, a, a2, _ = two_classes(api)
    get = lambda q: api.call("GET", "/gradebook" + q, t).json()["rows"]  # noqa: E731
    assert [r["student"] for r in get("?q=ben")] == ["Ben Adams"]
    assert [r["class"] for r in get("?q=history")] == [k2["name"]]
    assert get("?q=nobody") == []
    # several values inside one filter widen it; different filters narrow each other
    assert len(get(f"?class_id={k['id']}&class_id={k2['id']}")) == 2
    assert [r["class"] for r in get(f"?class_id={k2['id']}")] == [k2["name"]]
    assert [r["assignment_id"] for r in get(f"?assignment_id={a['id']}")] == [a["id"]]
    assert get(f"?class_id={k2['id']}&assignment_id={a['id']}") == []
    assert [r["mode"] for r in get("?mode=formative")] == ["formative"]
    assert [r["student"] for r in get("?status=needs_review")] == ["Ana Rivera"]
    assert [r["student"] for r in get("?status=not_started")] == ["Ben Adams"]
    assert len(get("?status=not_started&status=needs_review")) == 2


def test_gradebook_csv_matches_the_filtered_screen_and_stays_private(api):
    t, k, k2, a, a2, _ = two_classes(api)
    rows = api.call("GET", "/gradebook?mode=summative&sort=name", t).json()["rows"]
    csv = api.call("GET", "/gradebook.csv?mode=summative&sort=name", t).text.strip().splitlines()
    assert csv[0].endswith(",Class") and [line.split(",")[0] for line in csv[1:]] == [r["student"] for r in rows]
    other, _ = api.teacher("Mr. Lee")
    theirs = api.call("GET", "/gradebook", other).json()
    assert theirs["rows"] == [] and theirs["options"]["classes"] == [] and theirs["options"]["assignments"] == []
    s, _ = api.student("Someone Else")
    assert api.call("GET", "/gradebook", s).status_code in (403, 404)
