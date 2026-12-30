"""Shared test setup."""

import pytest

import main
from catalog import MOCK_POSTS


@pytest.fixture(autouse=True)
def no_real_claude_calls(monkeypatch):
    """
    llm.py loads backend/.env, so a developer's real ANTHROPIC_API_KEY would
    otherwise make /audit tests call (and bill) the Claude API. Tests that
    need the "configured" path set a fake key and stub generate_feed_audit.
    """

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("CLAUDE_MODEL", raising=False)


@pytest.fixture(autouse=True)
def mock_catalog(monkeypatch):
    """
    API tests run on the 16 original mock posts, so adding curated videos to
    content/tiktok_videos.json never changes algorithm tests (the golden
    sequences were recorded on this catalog). Video behavior is tested with
    explicit fixture catalogs in test_catalog.py.
    """

    monkeypatch.setattr(main, "POSTS", MOCK_POSTS)
