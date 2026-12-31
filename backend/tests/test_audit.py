"""Tests for the deterministic feed-audit analytics (audit.py)."""

import random

import pytest

import audit
import signals
from audit import (
    MAX_CATALOG_FRACTION,
    MIN_EXPOSURES,
    MIN_LIKES,
    build_feed_metrics,
    effective_topics,
    narrowing_assessment,
    random_feed_baseline,
    summarize_posts,
    topic_distribution,
)
from catalog import MOCK_POSTS as POSTS  # algorithm tests use the fixed mock catalog
from recommender import recommend


def post(post_id, *tags):
    return {"id": post_id, "tags": list(tags)}


def run_session(action, steps):
    """Follow the real recommender for `steps` posts, always taking `action`."""

    interactions = []
    for _ in range(steps):
        selected = recommend(interactions, POSTS).selected
        interactions.append({"post_id": selected["post_id"], "action": action})
    return interactions


def exposed_posts(interactions):
    lookup = {p["id"]: p for p in POSTS}
    return [lookup[i["post_id"]] for i in interactions]


# --- topic distribution and effective topics --------------------------------


def test_each_post_counts_once_regardless_of_tag_count():
    dist = topic_distribution([post(1, "a"), post(2, "b", "c", "d", "e")])

    # Post 1 is half the feed; post 2's half is split across four tags.
    assert dist["a"] == pytest.approx(0.5)
    assert dist["b"] == pytest.approx(0.125)
    assert sum(dist.values()) == pytest.approx(1.0)


def test_empty_distribution():
    assert topic_distribution([]) == {}


def test_single_topic_is_one_effective_topic():
    assert effective_topics({"urbanism": 1.0}) == pytest.approx(1.0)


def test_even_mix_of_four_topics_is_four_effective_topics():
    dist = {"urbanism": 0.25, "fashion": 0.25, "music": 0.25, "politics": 0.25}
    assert effective_topics(dist) == pytest.approx(4.0)


def test_imbalanced_mix_counts_as_fewer_topics():
    assert effective_topics({"urbanism": 0.9, "fashion": 0.05, "music": 0.05}) < 1.5


# --- sample-size guards -----------------------------------------------------


def test_spread_is_withheld_below_minimum_sample():
    small = summarize_posts([post(1, "a"), post(2, "b")], min_posts=3)

    assert small["sufficient_data"] is False
    assert small["effective_topics"] is None
    # The raw distribution is still shown; only the summary statistic is withheld.
    assert [t["topic"] for t in small["topics"]] == ["a", "b"]


def test_spread_is_reported_at_minimum_sample():
    enough = summarize_posts([post(1, "a"), post(2, "b"), post(3, "a")], min_posts=3)

    assert enough["sufficient_data"] is True
    assert enough["effective_topics"] == pytest.approx(1.89, abs=0.01)
    assert enough["dominant_topic"] == "a"
    assert enough["dominant_share"] == pytest.approx(66.7)
    assert enough["topics"][0] == {"topic": "a", "share": 66.7, "post_count": 2}


def test_topics_are_ordered_by_share_then_name():
    summary = summarize_posts([post(1, "b"), post(2, "a")], min_posts=1)
    assert [t["topic"] for t in summary["topics"]] == ["a", "b"]


def test_empty_summary():
    summary = summarize_posts([], min_posts=1)
    assert summary["dominant_topic"] is None
    assert summary["dominant_share"] is None
    assert summary["topics"] == []


# --- exposure vs liked ------------------------------------------------------


def test_liked_uses_positive_signal_weights_from_signals():
    assert audit.ACTION_WEIGHTS is signals.ACTION_WEIGHTS
    assert audit.POSITIVE_ACTIONS == {a for a, w in signals.ACTION_WEIGHTS.items() if w > 0}
    assert audit.POSITIVE_ACTIONS == {"like"}


def test_exposure_counts_every_response_and_liked_only_likes():
    interactions = [
        {"post_id": 1, "action": "like"},
        {"post_id": 2, "action": "skip"},
        {"post_id": 3, "action": "not_interested"},
    ]
    metrics = build_feed_metrics(interactions, POSTS)

    assert metrics["interaction_count"] == 3
    assert metrics["exposure"]["post_count"] == 3
    assert metrics["liked"]["post_count"] == 1
    assert metrics["exposure"]["min_posts"] == MIN_EXPOSURES
    assert metrics["liked"]["min_posts"] == MIN_LIKES
    assert metrics["catalog_topic_count"] == len({t for p in POSTS for t in p["tags"]})
    assert metrics["limitations"]


def test_empty_history():
    metrics = build_feed_metrics([], POSTS)

    assert metrics["exposure"]["post_count"] == 0
    assert metrics["liked"]["dominant_topic"] is None
    assert metrics["narrowing"]["level"] is None


# --- narrowing --------------------------------------------------------------


def test_narrowing_needs_minimum_exposures():
    result = narrowing_assessment(POSTS[: MIN_EXPOSURES - 1], POSTS)

    assert result["level"] is None
    assert result["more_varied_random_pct"] is None
    assert result["reason"] == f"Needs at least {MIN_EXPOSURES} posts; {MIN_EXPOSURES - 1} so far."


def test_narrowing_is_not_measured_near_the_end_of_the_catalog():
    last_measurable = int(MAX_CATALOG_FRACTION * len(POSTS))

    assert narrowing_assessment(POSTS[:last_measurable], POSTS)["level"] is not None

    result = narrowing_assessment(POSTS[: last_measurable + 1], POSTS)
    assert result["level"] is None
    assert f"{last_measurable + 1} of {len(POSTS)}" in result["reason"]


@pytest.mark.parametrize("steps", [5, 8, 12])
def test_liking_everything_served_is_flagged_as_narrowing(steps):
    result = narrowing_assessment(exposed_posts(run_session("like", steps)), POSTS)

    assert result["level"] == "high"
    assert result["more_varied_random_pct"] >= 90
    assert result["reason"] is None


@pytest.mark.parametrize("steps", [5, 8, 12])
def test_skipping_everything_served_is_not_flagged(steps):
    result = narrowing_assessment(exposed_posts(run_session("skip", steps)), POSTS)
    assert result["level"] == "low"


def test_narrowing_reports_its_comparison_inputs():
    result = narrowing_assessment(POSTS[:6], POSTS)

    assert result["baseline_samples"] == audit.BASELINE_SAMPLES
    assert result["baseline_seed"] == audit.BASELINE_SEED
    assert result["thresholds"] == {"high": 90.0, "moderate": 70.0}
    assert result["random_median_effective_topics"] > 0


def test_narrowing_is_deterministic():
    feed = POSTS[:7]
    assert narrowing_assessment(feed, POSTS) == narrowing_assessment(feed, POSTS)


def test_baseline_does_not_depend_on_catalog_order():
    shuffled = POSTS[:]
    random.Random(7).shuffle(shuffled)

    assert random_feed_baseline(POSTS, 6) == random_feed_baseline(shuffled, 6)
    assert narrowing_assessment(POSTS[:6], POSTS) == narrowing_assessment(POSTS[:6], shuffled)


def test_thresholds_have_the_documented_false_positive_rate():
    """
    The cut-offs are percentiles of random feeds, so random feeds themselves
    should be labeled "high" about 10% of the time and at least "moderate"
    about 30% of the time. Uses a seed different from the baseline's.
    """

    rng = random.Random(2026)
    lengths = range(MIN_EXPOSURES, int(MAX_CATALOG_FRACTION * len(POSTS)) + 1)
    levels = [
        narrowing_assessment(rng.sample(POSTS, n), POSTS)["level"]
        for n in lengths
        for _ in range(300)
    ]

    high = levels.count("high") / len(levels)
    at_least_moderate = (levels.count("high") + levels.count("moderate")) / len(levels)

    assert 0.07 <= high <= 0.13
    assert 0.25 <= at_least_moderate <= 0.35


def test_ties_count_as_half_so_indistinguishable_feeds_are_not_flagged():
    # Every post has the same tag, so every possible feed is equally varied.
    catalog = [post(i, "same") for i in range(1, 11)]
    result = narrowing_assessment(catalog[:5], catalog)

    assert result["more_varied_random_pct"] == 50.0
    assert result["level"] == "low"
