"""Tests for the content library: mock posts, curated videos, and their validation."""

import json

import pytest
from fastapi.testclient import TestClient

import catalog
import main
from catalog import (
    DEFAULT_VIDEO_CATALOG_PATH,
    MOCK_POSTS,
    CatalogError,
    build_catalog,
    load_video_posts,
    video_catalog_path,
)

client = TestClient(main.app)

# TikTok's own documentation example (developers.tiktok.com/doc/embed-player).
VIDEO_ID = "6718335390845095173"


def video_entry(**overrides):
    entry = {
        "id": 101,
        "title": "A dog enjoying a boat ride",
        "tags": ["animals", "lifestyle"],
        "tone": "calm",
        "intensity": 1,
        "media": {
            "provider": "tiktok",
            "video_id": VIDEO_ID,
            "creator": "scout2015",
            "source_url": f"https://www.tiktok.com/@scout2015/video/{VIDEO_ID}",
        },
    }
    entry.update(overrides)
    return entry


def write(tmp_path, data):
    path = tmp_path / "videos.json"
    path.write_text(json.dumps(data) if not isinstance(data, str) else data)
    return path


# --- shipped content ---------------------------------------------------------


def test_mock_posts_are_preserved():
    assert len(MOCK_POSTS) == 16
    assert all("media" not in post for post in MOCK_POSTS)


def test_shipped_video_file_is_valid_and_compatible_with_mock_posts():
    videos = load_video_posts(DEFAULT_VIDEO_CATALOG_PATH)
    combined = build_catalog(MOCK_POSTS, videos)

    assert len(combined) == len(MOCK_POSTS) + len(videos)
    assert all(post["media"]["provider"] == "tiktok" for post in videos)


def test_app_catalog_is_mock_posts_plus_videos():
    assert catalog.POSTS[: len(MOCK_POSTS)] == MOCK_POSTS
    assert all("media" in post for post in catalog.POSTS[len(MOCK_POSTS):])


# --- loading -----------------------------------------------------------------


def test_valid_entry_loads_with_the_same_fields_as_a_mock_post(tmp_path):
    [post] = load_video_posts(write(tmp_path, [video_entry()]))

    assert set(post) == set(MOCK_POSTS[0]) | {"media"}
    assert post["media"]["video_id"] == VIDEO_ID


def test_missing_file_means_no_videos(tmp_path):
    assert load_video_posts(tmp_path / "absent.json") == []


def test_invalid_json_is_rejected(tmp_path):
    with pytest.raises(CatalogError, match="not valid JSON"):
        load_video_posts(write(tmp_path, "[{"))


def test_non_list_is_rejected(tmp_path):
    with pytest.raises(CatalogError, match="expected a JSON list"):
        load_video_posts(write(tmp_path, {"videos": []}))


def media(**overrides):
    return {**video_entry()["media"], **overrides}


@pytest.mark.parametrize(
    "overrides, message",
    [
        ({"media": media(video_id=6718335390845095173)}, "video_id"),  # a number loses precision in JS
        ({"media": media(video_id="67183353abc")}, "video_id"),
        ({"media": media(provider="youtube")}, "provider"),
        ({"media": media(creator="bad handle!")}, "creator"),
        (
            {"media": media(source_url=f"https://www.tiktok.com/@scout2015/video/{VIDEO_ID}?lang=en")},
            "canonical video URL",
        ),
        ({"media": media(source_url=f"https://www.tiktok.com/@someone_else/video/{VIDEO_ID}")}, "canonical"),
        ({"tags": []}, "tags"),
        ({"tags": ["Animals"]}, "lowercase"),
        ({"tags": ["animals", "animals"]}, "duplicate tags"),
        ({"intensity": 6}, "intensity"),
        ({"title": "   "}, "blank"),
        ({"colour": "red"}, "colour"),  # typos in field names are caught
    ],
)
def test_invalid_entries_are_rejected_with_their_position(tmp_path, overrides, message):
    path = write(tmp_path, [video_entry(id=101), video_entry(id=102, **overrides)])

    with pytest.raises(CatalogError, match="entry 1 is invalid") as error:
        load_video_posts(path)
    assert message in str(error.value)


def test_title_and_tone_are_trimmed(tmp_path):
    [post] = load_video_posts(write(tmp_path, [video_entry(title="  Boat day ", tone=" calm ")]))
    assert (post["title"], post["tone"]) == ("Boat day", "calm")


# --- combining sources ---------------------------------------------------------


def test_video_ids_must_not_collide_with_mock_post_ids(tmp_path):
    videos = load_video_posts(write(tmp_path, [video_entry(id=MOCK_POSTS[0]["id"])]))

    with pytest.raises(CatalogError, match="duplicate post ids"):
        build_catalog(MOCK_POSTS, videos)


def test_the_same_video_cannot_be_listed_twice(tmp_path):
    videos = load_video_posts(write(tmp_path, [video_entry(id=101), video_entry(id=102)]))

    with pytest.raises(CatalogError, match="more than once"):
        build_catalog(MOCK_POSTS, videos)


@pytest.mark.parametrize("raw", [None, "", "  "])
def test_default_catalog_path(raw):
    assert video_catalog_path(raw) == DEFAULT_VIDEO_CATALOG_PATH


def test_relative_catalog_path_resolves_against_backend(tmp_path):
    assert video_catalog_path("tests/x.json") == DEFAULT_VIDEO_CATALOG_PATH.parent.parent / "tests" / "x.json"
    assert video_catalog_path(str(tmp_path / "v.json")) == tmp_path / "v.json"


# --- serving -------------------------------------------------------------------


@pytest.fixture
def catalog_with_video(tmp_path, monkeypatch):
    videos = load_video_posts(write(tmp_path, [video_entry(tags=["urbanism", "humor"])]))
    posts = build_catalog(MOCK_POSTS, videos)
    monkeypatch.setattr(main, "POSTS", posts)
    return posts


def test_video_post_is_served_with_its_media(catalog_with_video):
    # Liking post 1 (urbanism, transportation, policy) raises every urbanism post.
    history = [{"post_id": p["id"], "action": "skip"} for p in catalog_with_video if p["id"] not in (1, 101)]
    history.append({"post_id": 1, "action": "like"})

    served = client.post("/recommend", json=history).json()

    assert served["next_post"]["id"] == 101
    assert served["next_post"]["media"] == video_entry()["media"]
    assert served["catalog_size"] == 17


def test_media_does_not_affect_scoring(catalog_with_video):
    served = client.post("/recommend", json=[{"post_id": 1, "action": "like"}]).json()
    video = next(c for c in served["trace"]["candidates"] if c["post_id"] == 101)

    # urbanism +2, humor 0: the score is the tag sum, nothing else.
    assert video["score"] == 2
    assert {c["tag"] for c in video["contributions"]} == {"urbanism", "humor"}


def test_posts_endpoint_includes_media(catalog_with_video):
    posts = client.get("/posts").json()
    assert posts[-1]["media"]["video_id"] == VIDEO_ID
    assert "media" not in posts[0]
