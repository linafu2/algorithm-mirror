"""
Content library: the 16 original mock text posts plus curated TikTok videos.

- MOCK_POSTS are kept unchanged as fallback content, and as the fixed catalog
  the algorithm tests run on (curated content must not change those tests).
- Video posts are curated by hand in content/tiktok_videos.json and
  validated at startup; a malformed entry stops the app with a clear error.
  Only metadata is stored. Videos are played by TikTok's official embed
  player and never downloaded or rehosted.

Keep posts ordered however is convenient: ranking never depends on list
order (ties are broken by post id in recommender.ranking_key).
"""

import json
import os
import re
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, Sequence

from pydantic import BaseModel, ConfigDict, Field, ValidationError, field_validator, model_validator

Post = Dict[str, Any]

DEFAULT_VIDEO_CATALOG_PATH = Path(__file__).resolve().parent / "content" / "tiktok_videos.json"

MOCK_POSTS: List[Post] = [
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


# --- Curated TikTok videos ---------------------------------------------------

# TikTok usernames: letters, digits, underscores and periods, at most 24 chars.
_CREATOR = r"[A-Za-z0-9._]{1,24}"
_TAG = re.compile(r"^[a-z][a-z0-9-]*$")


class TikTokMedia(BaseModel):
    """Where a video lives. Only identifiers and attribution are stored."""

    model_config = ConfigDict(extra="forbid", frozen=True)

    provider: Literal["tiktok"]
    # A string, never a number: TikTok IDs (~7e18) exceed JavaScript's
    # largest exactly representable integer (2^53 ~ 9e15).
    video_id: str = Field(pattern=r"^[0-9]{1,20}$")
    creator: str = Field(pattern=rf"^{_CREATOR}$")
    source_url: str

    @model_validator(mode="after")
    def source_url_matches_video(self) -> "TikTokMedia":
        expected = f"https://www.tiktok.com/@{self.creator}/video/{self.video_id}"
        if self.source_url != expected:
            raise ValueError(
                f"source_url must be the canonical video URL {expected!r} "
                "(no query string), matching creator and video_id"
            )
        return self


class VideoPost(BaseModel):
    """A catalog entry for a video. Same fields as a mock post, plus media."""

    model_config = ConfigDict(extra="forbid")

    id: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=200)  # curator's summary
    tags: List[str] = Field(min_length=1)
    tone: str = Field(min_length=1)
    intensity: int = Field(ge=1, le=5)
    media: TikTokMedia

    @field_validator("title", "tone")
    @classmethod
    def not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("must not be blank")
        return value.strip()

    @field_validator("tags")
    @classmethod
    def tags_are_normalized_and_unique(cls, tags: List[str]) -> List[str]:
        bad = [tag for tag in tags if not _TAG.match(tag)]
        if bad:
            raise ValueError(f"tags must be lowercase words or hyphenated words: {bad}")
        if len(set(tags)) != len(tags):
            raise ValueError(f"duplicate tags: {tags}")
        return tags


class CatalogError(ValueError):
    """The curated content is invalid; raised at startup."""


def load_video_posts(path: Path) -> List[Post]:
    """Read and validate the curated video file. A missing file means no videos."""

    if not path.exists():
        return []
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
    except json.JSONDecodeError as exc:
        raise CatalogError(f"{path}: not valid JSON ({exc})") from exc
    if not isinstance(raw, list):
        raise CatalogError(f"{path}: expected a JSON list of video posts")

    posts: List[Post] = []
    for index, entry in enumerate(raw):
        try:
            posts.append(VideoPost.model_validate(entry).model_dump())
        except ValidationError as exc:
            raise CatalogError(f"{path}: entry {index} is invalid:\n{exc}") from exc
    return posts


def build_catalog(mock_posts: Sequence[Post], video_posts: Sequence[Post]) -> List[Post]:
    """Combine content sources, rejecting ID collisions and repeated videos."""

    posts = [*mock_posts, *video_posts]

    seen_ids: Dict[int, int] = {}
    for post in posts:
        seen_ids[post["id"]] = seen_ids.get(post["id"], 0) + 1
    duplicate_ids = sorted(i for i, n in seen_ids.items() if n > 1)
    if duplicate_ids:
        raise CatalogError(f"duplicate post ids: {duplicate_ids}")

    video_ids = [post["media"]["video_id"] for post in video_posts]
    repeated = sorted({v for v in video_ids if video_ids.count(v) > 1})
    if repeated:
        raise CatalogError(f"the same TikTok video appears more than once: {repeated}")

    return posts


def video_catalog_path(raw: Optional[str]) -> Path:
    """VIDEO_CATALOG_PATH, relative paths resolved against backend/."""

    if raw is None or not raw.strip():
        return DEFAULT_VIDEO_CATALOG_PATH
    path = Path(raw.strip())
    return path if path.is_absolute() else Path(__file__).resolve().parent / path


POSTS: List[Post] = build_catalog(
    MOCK_POSTS,
    load_video_posts(video_catalog_path(os.getenv("VIDEO_CATALOG_PATH"))),
)
