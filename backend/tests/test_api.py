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

import llm
import main
from audit import build_feed_metrics
from catalog import MOCK_POSTS as POSTS  # algorithm tests use the fixed mock catalog
from config import DEFAULT_CLAUDE_MODEL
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


def fake_audit(**overrides):
    fields = dict(summary="s", dominant_patterns=["p"], user_reflection="r", suggested_action="a")
    return FeedAudit(**{**fields, **overrides})


@pytest.fixture
def claude_ok(monkeypatch):
    """Pretend Claude is configured and returns a fixed interpretation."""

    calls = []

    def generate(metrics, recent_interactions):
        calls.append({"metrics": metrics, "recent": recent_interactions})
        return fake_audit()

    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")
    monkeypatch.setattr(llm, "generate_feed_audit", generate)
    return calls


def test_title_is_optional_everywhere(claude_ok):
    bare = [{"post_id": 1, "action": "like"}]

    assert client.post("/recommend", json=bare).status_code == 200
    assert client.post("/trace", json={"interactions": bare}).status_code == 200
    audit = client.post("/audit", json={"interactions": bare})
    assert audit.status_code == 200
    assert audit.json()["metrics"]["interaction_count"] == 1


# --- /audit: metrics never depend on Claude ---------------------------------

HISTORY = [
    {"post_id": 1, "action": "like", "title": "t1"},
    {"post_id": 2, "action": "skip"},
    {"post_id": 3, "action": "like"},
    {"post_id": 5, "action": "not_interested"},
    {"post_id": 8, "action": "like"},
]


def test_audit_with_claude(claude_ok):
    response = client.post("/audit", json={"interactions": HISTORY})
    body = response.json()

    assert response.status_code == 200
    assert body["ai_status"] == "ok"
    assert body["ai_message"] is None
    assert body["ai_analysis"] == fake_audit().model_dump()
    assert "narrowing_level" not in body["ai_analysis"]

    # Claude receives exactly the metrics the client receives.
    assert claude_ok[0]["metrics"] == body["metrics"]
    assert [i["post_id"] for i in claude_ok[0]["recent"]] == [1, 2, 3, 5, 8]


def test_audit_sends_only_the_ten_most_recent_interactions(claude_ok):
    history = [{"post_id": p["id"], "action": "skip"} for p in POSTS[:12]]
    client.post("/audit", json={"interactions": history})

    assert [i["post_id"] for i in claude_ok[0]["recent"]] == [p["id"] for p in POSTS[2:12]]


def test_audit_without_api_key_returns_metrics(monkeypatch):
    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)

    def must_not_be_called(*_, **__):
        raise AssertionError("Claude must not be called without an API key")

    monkeypatch.setattr(llm, "generate_feed_audit", must_not_be_called)

    response = client.post("/audit", json={"interactions": HISTORY})
    body = response.json()

    assert response.status_code == 200
    assert body["ai_status"] == "not_configured"
    assert body["ai_analysis"] is None
    assert "ANTHROPIC_API_KEY" in body["ai_message"]
    assert body["metrics"]["exposure"]["post_count"] == 5


def test_blank_api_key_counts_as_not_configured(monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "   ")
    assert client.post("/audit", json={"interactions": HISTORY}).json()["ai_status"] == "not_configured"


def test_audit_when_claude_fails_returns_metrics_without_leaking_details(monkeypatch, caplog):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "test-key")

    def boom(*_, **__):
        raise RuntimeError("secret-internal-detail")

    monkeypatch.setattr(llm, "generate_feed_audit", boom)

    response = client.post("/audit", json={"interactions": HISTORY})
    body = response.json()

    assert response.status_code == 200
    assert body["ai_status"] == "failed"
    assert body["ai_analysis"] is None
    assert body["metrics"] == client_metrics(HISTORY)
    assert "secret-internal-detail" not in response.text
    # ...but the cause is logged for the operator.
    assert "secret-internal-detail" in caplog.text


def client_metrics(history):
    return build_feed_metrics(
        [{"post_id": i["post_id"], "action": i["action"], "title": i.get("title")} for i in history],
        POSTS,
    )


def test_model_is_configurable(monkeypatch):
    monkeypatch.setenv("CLAUDE_MODEL", "claude-test-model")
    assert llm.configured_model() == "claude-test-model"

    monkeypatch.delenv("CLAUDE_MODEL")
    assert llm.configured_model() == DEFAULT_CLAUDE_MODEL


def test_prompt_contains_metrics_and_simulation_framing():
    metrics = build_feed_metrics([{"post_id": 1, "action": "like"}], POSTS)
    prompt = llm.build_prompt(metrics, [{"post_id": 1, "action": "like", "title": None}])

    assert '"narrowing"' in prompt
    assert "SIMULATION" in prompt
    assert "post 1" in prompt  # untitled interactions are still identifiable


def test_explain_endpoint_was_removed():
    assert client.post("/explain", json={"profile": {}, "recent_interactions": []}).status_code == 404
