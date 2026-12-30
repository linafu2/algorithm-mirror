"""Shared test setup."""

import pytest


@pytest.fixture(autouse=True)
def no_real_claude_calls(monkeypatch):
    """
    llm.py loads backend/.env, so a developer's real ANTHROPIC_API_KEY would
    otherwise make /audit tests call (and bill) the Claude API. Tests that
    need the "configured" path set a fake key and stub generate_feed_audit.
    """

    monkeypatch.delenv("ANTHROPIC_API_KEY", raising=False)
    monkeypatch.delenv("CLAUDE_MODEL", raising=False)
