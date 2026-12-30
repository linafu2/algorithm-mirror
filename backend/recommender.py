"""
Transparent tag-affinity recommender: the ONLY scoring implementation.

/recommend, /trace, the recommendation trace and interaction impact all call
these functions, so an explanation is always computed by the same code that
served the recommendation it explains.

Pipeline (kept deliberately small; Phase 4 expands it into explicit stages):

    interactions ─► build_profile ─► eligible_posts ─► rank_candidates ─► select

Scores are heuristic affinity sums, not calibrated probabilities.
"""

from dataclasses import dataclass
from typing import Any, Iterable, List, Mapping, Optional, Sequence, TypedDict

from signals import action_weight

# Bump whenever profile construction, scoring, or ordering semantics change,
# so stored/displayed explanations can be tied to the logic that produced them.
SCORING_VERSION = "tag-affinity-v1"

Post = Mapping[str, Any]
Interaction = Mapping[str, Any]  # needs "post_id" and "action"


class Contribution(TypedDict):
    tag: str
    contribution: float


class ScoredCandidate(TypedDict):
    post_id: int
    title: str
    tags: List[str]
    score: float
    contributions: List[Contribution]


@dataclass(frozen=True)
class Recommendation:
    """Everything the recommender knew and decided at one serving moment."""

    profile: dict[str, float]
    ranked: List[ScoredCandidate]  # best first; full eligible pool
    selected: Optional[ScoredCandidate]  # ranked[0], or None if exhausted


def build_profile(
    interactions: Iterable[Interaction],
    posts: Sequence[Post],
) -> dict[str, float]:
    """
    Reconstruct the simulated user profile from interaction history.

    Every interaction adds its action weight to each tag of the interacted
    post. Interactions with posts missing from the catalog are ignored here
    (the API layer rejects them before they reach this function).
    """

    post_lookup = {post["id"]: post for post in posts}
    profile: dict[str, float] = {}

    for interaction in interactions:
        post = post_lookup.get(interaction["post_id"])
        if post is None:
            continue

        weight = action_weight(interaction["action"])
        for tag in post["tags"]:
            profile[tag] = profile.get(tag, 0.0) + weight

    return profile


def score_post(post: Post, profile: Mapping[str, float]) -> ScoredCandidate:
    """
    Score one candidate: the sum of the profile's affinity for each of its tags.

    Values are left unrounded; rounding is a presentation concern handled by
    the explanation layer, AFTER ordering has been decided.
    """

    contributions: List[Contribution] = [
        {"tag": tag, "contribution": profile.get(tag, 0.0)}
        for tag in post["tags"]
    ]

    return {
        "post_id": post["id"],
        "title": post["title"],
        "tags": list(post["tags"]),
        "score": sum(c["contribution"] for c in contributions),
        "contributions": contributions,
    }


def ranking_key(candidate: ScoredCandidate) -> tuple[float, int]:
    """
    Deterministic total order: highest score first, then lowest post id.

    The explicit id tie-break makes the ranking independent of catalog order.
    """

    return (-candidate["score"], candidate["post_id"])


def eligible_posts(
    interactions: Iterable[Interaction],
    posts: Sequence[Post],
) -> List[Post]:
    """Eligibility filter: a post can be served at most once per session."""

    seen_post_ids = {interaction["post_id"] for interaction in interactions}
    return [post for post in posts if post["id"] not in seen_post_ids]


def rank_candidates(
    candidates: Iterable[Post],
    profile: Mapping[str, float],
) -> List[ScoredCandidate]:
    """Score every candidate and return them best first."""

    return sorted(
        (score_post(post, profile) for post in candidates),
        key=ranking_key,
    )


def recommend(
    interactions: Sequence[Interaction],
    posts: Sequence[Post],
) -> Recommendation:
    """Run the full recommendation for the current interaction history."""

    profile = build_profile(interactions, posts)
    ranked = rank_candidates(eligible_posts(interactions, posts), profile)

    return Recommendation(
        profile=profile,
        ranked=ranked,
        selected=ranked[0] if ranked else None,
    )
