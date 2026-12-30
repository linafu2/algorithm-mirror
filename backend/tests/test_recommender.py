"""Unit tests for the shared recommender, signal definitions, and explanations."""

import random

import pytest

import audit
import rec_trace
import recommender
import signals
from rec_trace import build_interaction_impact, build_reason, build_recommendation_trace
from recommender import build_profile, rank_candidates, recommend


POSTS = [
    {"id": 1, "title": "Trains", "tags": ["urbanism", "transportation"]},
    {"id": 2, "title": "Algorithms", "tags": ["technology", "internet"]},
    {"id": 3, "title": "More tech", "tags": ["technology"]},
    {"id": 4, "title": "Streets", "tags": ["urbanism"]},
]


def like(post_id):
    return {"post_id": post_id, "action": "like"}


# --- Single source of truth for behavioral signals -------------------------

def test_every_component_uses_the_same_weight_table():
    assert audit.ACTION_WEIGHTS is signals.ACTION_WEIGHTS
    assert recommender.action_weight is signals.action_weight


def test_weights_cover_exactly_the_allowed_actions():
    assert set(signals.ACTION_WEIGHTS) == set(signals.ACTION_TYPES)
    assert signals.ACTION_TYPES == ("like", "skip", "not_interested")


def test_weights_are_read_only():
    with pytest.raises(TypeError):
        signals.ACTION_WEIGHTS["like"] = 100  # type: ignore[index]


def test_unknown_action_fails_loudly_instead_of_weighting_zero():
    with pytest.raises(ValueError, match="Unknown action"):
        build_profile([{"post_id": 1, "action": "love"}], POSTS)


# --- Ranking order ---------------------------------------------------------

def test_cold_start_ties_resolve_to_lowest_post_id():
    result = recommend([], POSTS)

    assert result.profile == {}
    assert [c["score"] for c in result.ranked] == [0, 0, 0, 0]
    assert [c["post_id"] for c in result.ranked] == [1, 2, 3, 4]
    assert result.selected["post_id"] == 1


@pytest.mark.parametrize("seed", range(5))
def test_ranking_is_independent_of_catalog_order(seed):
    shuffled = POSTS[:]
    random.Random(seed).shuffle(shuffled)
    interactions = [like(1)]  # urbanism +2, transportation +2

    assert recommend(interactions, shuffled).ranked == recommend(interactions, POSTS).ranked


def test_ranking_sorts_on_unrounded_scores():
    # Both scores round to 0.0 at 2 dp. If ranking used rounded scores they
    # would tie and the id tie-break would put post 3 first. The larger raw
    # score belongs to post 4, so a correct ranking puts post 4 first.
    profile = {"urbanism": 0.004, "technology": 0.001}
    ranked = rank_candidates([POSTS[2], POSTS[3]], profile)  # ids 3, 4

    assert [round(c["score"], 2) for c in ranked] == [0.0, 0.0]
    assert [c["post_id"] for c in ranked] == [4, 3]


def test_all_negative_scores_still_select_least_negative():
    interactions = [
        {"post_id": 2, "action": "not_interested"},  # technology -2, internet -2
        {"post_id": 1, "action": "skip"},            # urbanism -0.5, transportation -0.5
    ]
    result = recommend(interactions, POSTS)

    assert [(c["post_id"], c["score"]) for c in result.ranked] == [(4, -0.5), (3, -2.0)]
    assert result.selected["post_id"] == 4


def test_exhausted_feed_selects_nothing():
    result = recommend([like(p["id"]) for p in POSTS], POSTS)

    assert result.ranked == []
    assert result.selected is None


# --- Trace snapshot --------------------------------------------------------

def test_trace_selected_is_head_of_serve_time_ranking():
    trace = build_recommendation_trace([like(2)], POSTS)

    assert trace["selected"] == trace["candidates"][0]
    assert trace["selected"]["post_id"] == 3
    assert trace["scoring_version"] == recommender.SCORING_VERSION
    assert trace["interaction_count"] == 1


def test_trace_matches_recommender_decision():
    interactions = [like(2), {"post_id": 3, "action": "skip"}]
    result = recommend(interactions, POSTS)
    trace = build_recommendation_trace(interactions, POSTS)

    assert [c["post_id"] for c in trace["candidates"]] == [c["post_id"] for c in result.ranked]
    assert trace["selected"]["post_id"] == result.selected["post_id"]


def test_cold_start_trace_has_reason_but_no_impact():
    trace = build_recommendation_trace([], POSTS)

    assert trace["impact"] is None
    assert trace["selected"]["post_id"] == 1
    assert trace["reason"]["summary"].startswith("Cold start")


def test_exhausted_trace_keeps_last_interaction_impact():
    interactions = [like(p["id"]) for p in POSTS]
    trace = build_recommendation_trace(interactions, POSTS)

    assert trace["selected"] is None
    assert trace["candidates"] == []
    assert trace["reason"]["summary"] == "No more posts available."
    assert trace["impact"]["interaction"]["post_id"] == 4
    assert trace["impact"]["candidate_changes"] == []
    assert {c["tag"]: c["delta"] for c in trace["impact"]["profile_changes"]} == {"urbanism": 2.0}


# --- Reason summaries ------------------------------------------------------

def _scored(post_id, profile):
    return next(c for c in rank_candidates(POSTS, profile) if c["post_id"] == post_id)


def test_reason_positive_lists_contributing_tags_and_compact_score():
    profile = {"technology": 2.0, "internet": 2.0}
    reason = build_reason(_scored(2, profile), profile)

    assert reason["summary"] == (
        "Recommended because you seem interested in technology, internet (combined score: 4)."
    )
    assert reason["tag_scores"] == {"technology": 2.0, "internet": 2.0}


def test_reason_negative_and_zero_cases():
    negative = {"technology": -2.0}
    assert build_reason(_scored(3, negative), negative)["summary"].startswith(
        "Shown despite negative signals for technology"
    )

    unrelated = {"fashion": 2.0}
    assert build_reason(_scored(1, unrelated), unrelated)["summary"].startswith(
        "No strong tag match yet"
    )


def test_reason_without_selection_reports_exhaustion():
    assert build_reason(None, {"x": 1.0})["summary"] == "No more posts available."


# --- Interaction impact ----------------------------------------------------

def test_impact_uses_identical_pool_before_and_after():
    impact = build_interaction_impact([like(1)], POSTS)
    changes = impact["candidate_changes"]

    assert {c["post_id"] for c in changes} == {2, 3, 4}  # interacted post excluded
    assert sorted(c["before_rank"] for c in changes) == [1, 2, 3]
    assert sorted(c["after_rank"] for c in changes) == [1, 2, 3]


def test_impact_reports_rank_movement():
    impact = build_interaction_impact([like(1)], POSTS)
    streets = next(c for c in impact["candidate_changes"] if c["post_id"] == 4)

    # Before: all zero, so ids 2,3,4 ranked by id -> Streets is #3.
    # After liking Trains: urbanism +2 lifts Streets to #1.
    assert (streets["before_rank"], streets["after_rank"], streets["rank_change"]) == (3, 1, 2)
    assert (streets["before_score"], streets["after_score"], streets["score_delta"]) == (0.0, 2.0, 2.0)
    assert impact["candidate_changes"][0]["post_id"] == 4  # biggest mover first


def test_impact_is_none_for_empty_history():
    assert build_interaction_impact([], POSTS) is None


def test_rec_trace_reexports_shared_functions():
    # Older callers import these names from rec_trace; they must be the shared ones.
    assert rec_trace.build_profile is recommender.build_profile
    assert rec_trace.score_post is recommender.score_post
