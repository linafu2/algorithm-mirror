"""
Explanation layer for the transparent recommender.

Turns recommender output into display-ready, deterministic explanations:

- the recommendation trace (serve-time snapshot of profile + full ranking),
- the plain-language reason shown in the sidebar,
- the interaction impact (how the latest action changed profile and ranking).

This module never re-implements scoring: every number comes from
recommender.py. Rounding happens here, after the ranking order is fixed.
"""

from typing import Any, Dict, List, Mapping, Optional, Sequence

from recommender import (  # build_profile/score_post re-exported for callers/tests
    SCORING_VERSION,
    Interaction,
    Post,
    ScoredCandidate,
    build_profile,
    eligible_posts,
    rank_candidates,
    recommend,
    score_post,
)

__all__ = [
    "build_profile",
    "score_post",
    "build_reason",
    "build_interaction_impact",
    "build_recommendation_trace",
]


def _round(value: float) -> float:
    """Round for display; `+ 0.0` turns a negative zero into 0.0."""

    return round(value, 2) + 0.0


def _format(value: float) -> str:
    """Compact human-readable number for summaries: 6.0 -> '6', -0.5 -> '-0.5'."""

    return f"{_round(value):g}"


def _display_candidate(candidate: ScoredCandidate) -> Dict[str, Any]:
    return {
        "post_id": candidate["post_id"],
        "title": candidate["title"],
        "tags": candidate["tags"],
        "score": _round(candidate["score"]),
        "contributions": [
            {"tag": c["tag"], "contribution": _round(c["contribution"])}
            for c in candidate["contributions"]
        ],
    }


def _display_profile(profile: Mapping[str, float]) -> Dict[str, float]:
    return {tag: _round(value) for tag, value in profile.items()}


def build_reason(
    selected: Optional[ScoredCandidate],
    profile: Mapping[str, float],
) -> Dict[str, Any]:
    """Plain-language summary of why `selected` was served (or why nothing was)."""

    if selected is None:
        return {
            "summary": "No more posts available.",
            "score": 0.0,
            "matched_tags": [],
            "tag_scores": {},
        }

    score = selected["score"]
    tag_scores = {
        c["tag"]: _round(c["contribution"]) for c in selected["contributions"]
    }
    positive_tags = [tag for tag, value in tag_scores.items() if value > 0]
    negative_tags = [tag for tag, value in tag_scores.items() if value < 0]

    if not profile:
        summary = "Cold start: no preferences yet, so this is the default first post."
    elif score > 0:
        summary = (
            f"Recommended because you seem interested in {', '.join(positive_tags)} "
            f"(combined score: {_format(score)})."
        )
    elif score < 0:
        summary = (
            f"Shown despite negative signals for {', '.join(negative_tags)} "
            f"because it was the best remaining option (score: {_format(score)})."
        )
    else:
        summary = "No strong tag match yet; this post was chosen from the remaining pool."

    return {
        "summary": summary,
        "score": _round(score),
        "matched_tags": list(selected["tags"]),
        "tag_scores": tag_scores,
    }


def build_interaction_impact(
    interactions: Sequence[Interaction],
    posts: Sequence[Post],
) -> Optional[Dict[str, Any]]:
    """
    Explain how the most recent interaction changed:

    1. the simulated user profile (tags of the interacted post),
    2. candidate scores,
    3. candidate ranking positions.

    Controlled comparison: both rankings are computed over the SAME pool,
    the posts still eligible after the interaction, so every score/rank
    delta is attributable to the single profile change. (The interacted
    post itself is excluded from the "before" ranking, so "before rank" is
    its position among today's remaining posts, not necessarily the rank it
    held when the previous post was served.)
    """

    if not interactions:
        return None

    last_interaction = interactions[-1]
    post_lookup = {post["id"]: post for post in posts}
    interacted_post = post_lookup.get(last_interaction["post_id"])
    if interacted_post is None:
        return None

    before_profile = build_profile(interactions[:-1], posts)
    after_profile = build_profile(interactions, posts)

    profile_changes = []
    for tag in interacted_post["tags"]:
        before_value = before_profile.get(tag, 0.0)
        after_value = after_profile.get(tag, 0.0)
        profile_changes.append({
            "tag": tag,
            "before": _round(before_value),
            "after": _round(after_value),
            "delta": _round(after_value - before_value),
        })

    pool = eligible_posts(interactions, posts)
    before_ranked = rank_candidates(pool, before_profile)
    after_ranked = rank_candidates(pool, after_profile)

    before_by_id = {
        candidate["post_id"]: (rank, candidate["score"])
        for rank, candidate in enumerate(before_ranked, start=1)
    }

    candidate_changes: List[Dict[str, Any]] = []
    for after_rank, candidate in enumerate(after_ranked, start=1):
        before_rank, before_score = before_by_id[candidate["post_id"]]
        after_score = candidate["score"]
        candidate_changes.append({
            "post_id": candidate["post_id"],
            "title": candidate["title"],
            "before_score": _round(before_score),
            "after_score": _round(after_score),
            "score_delta": _round(after_score - before_score),
            "before_rank": before_rank,
            "after_rank": after_rank,
            # Positive = moved up the ranking.
            "rank_change": before_rank - after_rank,
        })

    # Biggest movers first; ties keep the new ranking order (deterministic).
    candidate_changes.sort(
        key=lambda change: (
            -abs(change["score_delta"]),
            -abs(change["rank_change"]),
            change["after_rank"],
        )
    )

    return {
        "interaction": {
            "post_id": interacted_post["id"],
            "title": interacted_post["title"],
            "action": last_interaction["action"],
        },
        "profile_changes": profile_changes,
        "candidate_changes": candidate_changes,
    }


def build_recommendation_trace(
    interactions: Sequence[Interaction],
    posts: Sequence[Post],
) -> Dict[str, Any]:
    """
    Run the recommender and return the serve-time snapshot of its decision.

    `candidates` is the ranking AT THE MOMENT `selected` WAS SERVED
    (historical), with `selected` as its first entry. It is not a
    prediction of what will be served next: that depends on the user's
    next action.
    """

    recommendation = recommend(interactions, posts)

    return {
        "scoring_version": SCORING_VERSION,
        # The snapshot was computed from the first `interaction_count`
        # interactions of the session.
        "interaction_count": len(interactions),
        "profile": _display_profile(recommendation.profile),
        "selected": (
            _display_candidate(recommendation.selected)
            if recommendation.selected
            else None
        ),
        "candidates": [_display_candidate(c) for c in recommendation.ranked],
        "reason": build_reason(recommendation.selected, recommendation.profile),
        "impact": build_interaction_impact(interactions, posts),
    }
