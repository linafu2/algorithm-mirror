"""Tests for environment-driven configuration."""

import pytest
from fastapi.testclient import TestClient

import main
from config import (
    DEFAULT_ALLOWED_ORIGINS,
    DEFAULT_CLAUDE_MODEL,
    parse_allowed_origins,
    parse_claude_model,
)


@pytest.mark.parametrize("raw", [None, "", "   "])
def test_unset_or_blank_uses_local_default(raw):
    assert parse_allowed_origins(raw) == list(DEFAULT_ALLOWED_ORIGINS)


def test_parses_trims_strips_trailing_slash_and_dedupes():
    raw = " http://localhost:3000/ , https://mirror.example ,,http://localhost:3000"
    assert parse_allowed_origins(raw) == ["http://localhost:3000", "https://mirror.example"]


@pytest.mark.parametrize("raw", ["*", "http://localhost:3000,*"])
def test_wildcard_is_rejected(raw):
    with pytest.raises(ValueError, match="explicit origins"):
        parse_allowed_origins(raw)


def test_origin_without_scheme_is_rejected():
    with pytest.raises(ValueError, match="Invalid origin"):
        parse_allowed_origins("localhost:3000")


def test_only_separators_is_rejected():
    with pytest.raises(ValueError, match="no origins"):
        parse_allowed_origins(" , ")


def _preflight(origin):
    return TestClient(main.app).options(
        "/recommend",
        headers={
            "Origin": origin,
            "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "content-type",
        },
    )


def test_app_allows_default_frontend_origin():
    response = _preflight("http://localhost:3000")
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:3000"


def test_app_rejects_other_origins():
    response = _preflight("https://evil.example")
    assert "access-control-allow-origin" not in response.headers


@pytest.mark.parametrize("raw", [None, "", "   "])
def test_claude_model_defaults_when_unset(raw):
    assert parse_claude_model(raw) == DEFAULT_CLAUDE_MODEL


def test_claude_model_is_trimmed():
    assert parse_claude_model("  claude-sonnet-5-6 ") == "claude-sonnet-5-6"
