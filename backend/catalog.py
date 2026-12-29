"""
Content library.

Currently a curated set of mock text posts. Phase 2 replaces/augments this
with real short-video metadata while keeping these posts as a fallback.

Keep posts ordered however is convenient: ranking never depends on list
order (ties are broken by post id in recommender.ranking_key).
"""

from typing import Any, Dict, List

Post = Dict[str, Any]

POSTS: List[Post] = [
    {
        "id": 1,
        "title": "Why cities should build more trains",
        "tags": ["urbanism", "transportation", "policy"],
        "tone": "educational",
        "intensity": 2,
    },
    {
        "id": 2,
        "title": "Outfit ideas for walking around Boston",
        "tags": ["fashion", "lifestyle"],
        "tone": "aesthetic",
        "intensity": 1,
    },
    {
        "id": 3,
        "title": "A cat slowly knocking over a glass",
        "tags": ["animals", "humor"],
        "tone": "funny",
        "intensity": 1,
    },
    {
        "id": 4,
        "title": "The psychology of doomscrolling",
        "tags": ["psychology", "internet", "attention"],
        "tone": "reflective",
        "intensity": 3,
    },
    {
        "id": 5,
        "title": "How recommendation algorithms shape desire",
        "tags": ["technology", "philosophy", "internet"],
        "tone": "analytical",
        "intensity": 3,
    },
    {
        "id": 6,
        "title": "Beginner pottery wheel mistakes",
        "tags": ["art", "pottery", "education"],
        "tone": "educational",
        "intensity": 1,
    },
    {
        "id": 7,
        "title": "Gym motivation edit",
        "tags": ["fitness", "lifestyle"],
        "tone": "motivational",
        "intensity": 2,
    },
    {
        "id": 8,
        "title": "Political outrage clip",
        "tags": ["politics", "conflict", "news"],
        "tone": "outrage",
        "intensity": 5,
    },
    {
        "id": 9,
        "title": "Why Boston keeps redesigning its streets",
        "tags": [
            "urbanism",
            "transportation",
            "policy",
        ],
        "tone": "analytical",
        "intensity": 2,
    },
    {
        "id": 10,
        "title": "The weird psychology of infinite scroll",
        "tags": [
            "psychology",
            "internet",
            "attention",
        ],
        "tone": "reflective",
        "intensity": 3,
    },
    {
        "id": 11,
        "title": "A week of outfits I actually wore",
        "tags": [
            "fashion",
            "lifestyle",
        ],
        "tone": "casual",
        "intensity": 1,
    },
    {
        "id": 12,
        "title": "Making a tiny ceramic lamp from scratch",
        "tags": [
            "art",
            "pottery",
            "education",
        ],
        "tone": "creative",
        "intensity": 2,
    },
    {
        "id": 13,
        "title": "Why your feed starts feeling like you",
        "tags": [
            "technology",
            "internet",
            "psychology",
        ],
        "tone": "reflective",
        "intensity": 3,
    },
    {
        "id": 14,
        "title": "The case against car-dependent cities",
        "tags": [
            "urbanism",
            "transportation",
            "politics",
        ],
        "tone": "argumentative",
        "intensity": 4,
    },
    {
        "id": 15,
        "title": "Slow morning routine before class",
        "tags": [
            "lifestyle",
            "attention",
        ],
        "tone": "calm",
        "intensity": 1,
    },
    {
        "id": 16,
        "title": "Why outrage performs so well online",
        "tags": [
            "politics",
            "conflict",
            "internet",
            "attention",
        ],
        "tone": "analytical",
        "intensity": 4,
    },
]
