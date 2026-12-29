"""
Deterministic feed-audit analytics. Claude interprets these numbers; it
never computes or changes them.

Two distributions are measured separately, because they answer different
questions:

- exposure: what the recommender SHOWED (every post the user responded to);
- liked:    what the user POSITIVELY ENGAGED WITH: actions whose shared
            weight in signals.py is positive (currently only "like").

Each post counts once: its unit weight is split evenly across its tags, so a
post with four tags does not count four times.

Spread is reported as the *effective number of topics*, exp(Shannon entropy):
"as varied as an even mix of N topics". The concentration score that used to
be reported was just 100 minus normalized entropy, so it is dropped rather
than presented as a second, independent measurement.

Narrowing compares exposure with a null model: random, non-personalized feeds
of the same length drawn from the same catalog. Small samples always look
narrow (five posts can only touch a handful of topics), so a fixed threshold
on raw diversity would mislabel almost every short session.

All thresholds below are experimental design choices for this simulation,
not statistical standards or platform values.
"""

import math
import random
from collections import Counter
from functools import lru_cache
from typing import Any, Dict, Mapping, Sequence, Tuple

from signals import ACTION_WEIGHTS

Post = Mapping[str, Any]
Interaction = Mapping[str, Any]

POSITIVE_ACTIONS = frozenset(a for a, w in ACTION_WEIGHTS.items() if w > 0)

# Minimum sample sizes before summary statistics are reported.
MIN_EXPOSURES = 5
MIN_LIKES = 3

# Null model: seeded so the same history always yields the same result.
BASELINE_SAMPLES = 2000
BASELINE_SEED = 0

# Narrowing is only measured while at least a quarter of the catalog is
# unseen. Near the end, every feed has seen nearly the same posts (with 15 of
# 16 seen there are only 16 possible feeds), so the comparison loses meaning.
MAX_CATALOG_FRACTION = 0.75

# Share of random feeds that were MORE varied than the user's feed.
NARROWING_HIGH_AT = 90.0
NARROWING_MODERATE_AT = 70.0

# Effective-topic values closer than this are treated as ties.
_TIE_TOLERANCE = 1e-9

LIMITATIONS = [
    "Topics are the catalog's hand-assigned tags; they are a simplification of what posts are about.",
    "Only posts you responded to are counted; the post currently on screen is not included.",
    "The catalog is small and posts are never repeated, so exposure inevitably broadens as the feed runs out.",
    "Sample-size thresholds and narrowing cut-offs are design choices for this simulation, not statistical standards.",
    "These metrics describe this simulated session only. They do not describe your real interests or any real platform.",
]


def topic_distribution(posts: Sequence[Post]) -> Dict[str, float]:
    """Share of attention per topic; each post contributes a total weight of 1."""

    weights: Counter[str] = Counter()
    for post in posts:
        tags = post["tags"]
        for tag in tags:
            weights[tag] += 1.0 / len(tags)

    total = sum(weights.values())
    return {tag: weight / total for tag, weight in weights.items()} if total else {}


def effective_topics(distribution: Mapping[str, float]) -> float:
    """exp(Shannon entropy): 1.0 for a single topic, k for an even mix of k topics."""

    entropy = -sum(p * math.log(p) for p in distribution.values() if p > 0)
    return math.exp(entropy)


def _round(value: float, digits: int = 1) -> float:
    return round(value, digits) + 0.0


def summarize_posts(
    posts: Sequence[Post],
    min_posts: int,
) -> Dict[str, Any]:
    """Distribution plus summary statistics, withheld below `min_posts`."""

    distribution = topic_distribution(posts)
    counts = Counter(tag for post in posts for tag in set(post["tags"]))
    ranked = sorted(distribution.items(), key=lambda item: (-item[1], item[0]))
    sufficient = len(posts) >= min_posts

    return {
        "post_count": len(posts),
        "min_posts": min_posts,
        "sufficient_data": sufficient,
        "topics": [
            {"topic": tag, "share": _round(share * 100), "post_count": counts[tag]}
            for tag, share in ranked
        ],
        "dominant_topic": ranked[0][0] if ranked else None,
        "dominant_share": _round(ranked[0][1] * 100) if ranked else None,
        # Withheld for small samples: a spread statistic over two or three
        # posts mostly reflects how many tags those posts happen to have.
        "effective_topics": _round(effective_topics(distribution), 2) if sufficient else None,
    }


CatalogKey = Tuple[Tuple[int, Tuple[str, ...]], ...]


def _catalog_key(catalog: Sequence[Post]) -> CatalogKey:
    """Hashable, order-independent signature of the catalog's topics."""

    return tuple(sorted((post["id"], tuple(post["tags"])) for post in catalog))


@lru_cache(maxsize=128)
def _baseline_for(catalog_key: CatalogKey, length: int, samples: int, seed: int) -> Tuple[float, ...]:
    rng = random.Random(seed)
    pool = [{"id": post_id, "tags": list(tags)} for post_id, tags in catalog_key]
    return tuple(
        effective_topics(topic_distribution(rng.sample(pool, length)))
        for _ in range(samples)
    )


def random_feed_baseline(
    catalog: Sequence[Post],
    length: int,
    samples: int = BASELINE_SAMPLES,
    seed: int = BASELINE_SEED,
) -> Tuple[float, ...]:
    """
    Effective-topic values of `samples` random feeds of `length` posts.

    Depends only on the catalog's content (not its order) and the length, so
    results are cached: the catalog is static and only a few lengths occur.
    """

    return _baseline_for(_catalog_key(catalog), length, samples, seed)


def narrowing_assessment(
    exposed: Sequence[Post],
    catalog: Sequence[Post],
) -> Dict[str, Any]:
    """
    Compare exposure variety with random feeds of the same length.

    `more_varied_random_pct` is the percentage of random feeds that were
    more varied than the user's, counting ties as half (mid-rank), so a
    typical random-looking feed scores about 50.
    """

    n = len(exposed)
    base = {
        "level": None,
        "more_varied_random_pct": None,
        "random_median_effective_topics": None,
        "baseline_samples": BASELINE_SAMPLES,
        "baseline_seed": BASELINE_SEED,
        "thresholds": {"high": NARROWING_HIGH_AT, "moderate": NARROWING_MODERATE_AT},
        "reason": None,
    }

    if n < MIN_EXPOSURES:
        return {**base, "reason": f"Needs at least {MIN_EXPOSURES} posts; {n} so far."}
    if n > MAX_CATALOG_FRACTION * len(catalog):
        return {
            **base,
            "reason": (
                f"You have seen {n} of {len(catalog)} posts. This close to the end of the "
                "catalog, every feed has shown nearly the same posts, so narrowing cannot "
                "be measured meaningfully."
            ),
        }

    actual = effective_topics(topic_distribution(exposed))
    baseline = random_feed_baseline(catalog, n)

    more_varied = sum(1 for value in baseline if value > actual + _TIE_TOLERANCE)
    ties = sum(1 for value in baseline if abs(value - actual) <= _TIE_TOLERANCE)
    pct = 100.0 * (more_varied + 0.5 * ties) / len(baseline)

    if pct >= NARROWING_HIGH_AT:
        level = "high"
    elif pct >= NARROWING_MODERATE_AT:
        level = "moderate"
    else:
        level = "low"

    ordered = sorted(baseline)
    median = (ordered[(len(ordered) - 1) // 2] + ordered[len(ordered) // 2]) / 2

    return {
        **base,
        "level": level,
        "more_varied_random_pct": _round(pct),
        "random_median_effective_topics": _round(median, 2),
    }


def build_feed_metrics(
    interactions: Sequence[Interaction],
    posts: Sequence[Post],
) -> Dict[str, Any]:
    """All deterministic audit metrics for an interaction history."""

    post_lookup = {post["id"]: post for post in posts}
    exposed = [post_lookup[i["post_id"]] for i in interactions if i["post_id"] in post_lookup]
    liked = [
        post_lookup[i["post_id"]]
        for i in interactions
        if i["action"] in POSITIVE_ACTIONS and i["post_id"] in post_lookup
    ]

    return {
        "interaction_count": len(interactions),
        "catalog_topic_count": len({tag for post in posts for tag in post["tags"]}),
        "exposure": summarize_posts(exposed, MIN_EXPOSURES),
        "liked": summarize_posts(liked, MIN_LIKES),
        "narrowing": narrowing_assessment(exposed, posts),
        "limitations": LIMITATIONS,
    }
