"""
Integration tests through the real FastAPI app (no network, no API key).

The central property: the explanation shown to the user describes the
recommendation that was actually served.
"""

import json
import random
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

import main
from catalog import POSTS
from llm import FeedAudit

client = TestClient(main.app)
ACTIONS = ["like", "skip", "not_interested"]
GOLDEN = json.loads(
    (Path(__file__).parent / "fixtures" / "golden_sequences.json").read_text()
)


def recommend(interactions):
    response = client.post("/recommend", json=interactions)
    assert response.status_code == 200, response.text
    return response.json()


def play_session(rng, on_step=None):
    """Follow the served feed to exhaustion with random actions."""

    interactions = []
    while True:
        served = recommend(interactions)
        if on_step:
            on_step(interactions, served)
        if served["next_post"] is None:
            return interactions
        post = served["next_post"]
        interactions.append(
            {"post_id": post["id"], "action": rng.choice(ACTIONS), "title": post["title"]}
        )


# --- Behavior preservation -------------------------------------------------

@pytest.mark.parametrize("session", GOLDEN["sessions"], ids=lambda s: s["name"])
def test_served_sequence_matches_pre_refactor_golden(session):
    """The refactor must not change what users are served."""

    interactions = []
    for expected_id, expected_score, action in session["steps"]:
        served = recommend(interactions)
        assert served["next_post"]["id"] == expected_id
        assert served["reason"]["score"] == expected_score
        interactions.append({"post_id": expected_id, "action": action})

    final = recommend(interactions)
    assert final["next_post"] is None
    assert final["profile"] == session["final_profile"]


def test_golden_fixture_covers_full_catalog():
    assert GOLDEN["catalog_size"] == len(POSTS)
    assert all(len(s["steps"]) == len(POSTS) for s in GOLDEN["sessions"])


# --- Explanation describes the served recommendation -----------------------

def _assert_snapshot_consistent(interactions, served):
    trace = served["trace"]
    next_post = served["next_post"]

    if next_post is None:
        assert trace["selected"] is None
    else:
        assert trace["selected"]["post_id"] == next_post["id"]
        assert trace["candidates"][0] == trace["selected"]

    assert trace["interaction_count"] == len(interactions)
    assert served["reason"] == trace["reason"]
    assert served["profile"] == trace["profile"]

    # /trace recomputation of the same history is byte-for-byte the snapshot.
    recomputed = client.post("/trace", json={"interactions": interactions})
    assert recomputed.status_code == 200
    assert recomputed.json() == trace


@pytest.mark.parametrize("seed", range(10))
def test_snapshot_explains_served_post(seed):
    play_session(random.Random(seed), on_step=_assert_snapshot_consistent)


@pytest.mark.parametrize("seed", range(5))
def test_snapshot_explains_served_post_with_shuffled_catalog(seed, monkeypatch):
    shuffled = POSTS[:]
    random.Random(1000 + seed).shuffle(shuffled)
    monkeypatch.setattr(main, "POSTS", shuffled)

    play_session(random.Random(seed), on_step=_assert_snapshot_consistent)


def test_shuffled_catalog_does_not_change_cold_start(monkeypatch):
    shuffled = POSTS[:]
    random.Random(1).shuffle(shuffled)
    assert shuffled[0]["id"] != 1  # precondition: order really differs
    monkeypatch.setattr(main, "POSTS", shuffled)

    assert recommend([])["next_post"]["id"] == 1


# --- Edge cases ------------------------------------------------------------

def test_cold_start_response():
    served = recommend([])

    assert served["catalog_size"] == len(POSTS)
    assert served["profile"] == {}
    assert served["trace"]["impact"] is None
    assert served["trace"]["selected"]["post_id"] == served["next_post"]["id"] == 1
    assert served["reason"]["summary"].startswith("Cold start")


def test_exhausted_feed_still_reports_last_impact():
    interactions = [{"post_id": p["id"], "action": "like"} for p in POSTS]
    served = recommend(interactions)

    assert served["next_post"] is None
    assert served["trace"]["selected"] is None
    assert served["trace"]["candidates"] == []
    impact = served["trace"]["impact"]
    assert impact["interaction"]["post_id"] == POSTS[-1]["id"]
    assert impact["profile_changes"]


# --- Input validation ------------------------------------------------------

@pytest.mark.parametrize(
    "path,body",
    [
        ("/recommend", [{"post_id": 1, "action": "love"}]),
        ("/trace", {"interactions": [{"post_id": 1, "action": "love"}]}),
        ("/audit", {"interactions": [{"post_id": 1, "action": "love"}]}),
    ],
)
def test_unknown_action_is_rejected(path, body):
    assert client.post(path, json=body).status_code == 422


def test_unknown_post_is_rejected():
    response = client.post("/recommend", json=[{"post_id": 999, "action": "like"}])
    assert response.status_code == 422
    assert "999" in response.json()["detail"]


def test_duplicate_post_is_rejected():
    response = client.post(
        "/recommend",
        json=[{"post_id": 1, "action": "like"}, {"post_id": 1, "action": "like"}],
    )
    assert response.status_code == 422
    assert "Duplicate" in response.json()["detail"]


def test_title_is_optional_everywhere(monkeypatch):
    monkeypatch.setattr(
        main,
        "generate_feed_audit",
        lambda **_: FeedAudit(
            summary="s",
            dominant_patterns=["p"],
            narrowing_level="low",
            user_reflection="r",
            suggested_action="a",
        ),
    )
    bare = [{"post_id": 1, "action": "like"}]

    assert client.post("/recommend", json=bare).status_code == 200
    assert client.post("/trace", json={"interactions": bare}).status_code == 200
    audit = client.post("/audit", json={"interactions": bare})
    assert audit.status_code == 200
    assert audit.json()["metrics"]["interaction_count"] == 1
