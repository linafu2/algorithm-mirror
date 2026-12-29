"""
Runtime configuration read from environment variables.

Kept separate from main.py so parsing and validation are unit-testable
without starting the app.
"""

from typing import List, Optional

DEFAULT_ALLOWED_ORIGINS = ("http://localhost:3000",)


def parse_allowed_origins(raw: Optional[str]) -> List[str]:
    """
    Parse ALLOWED_ORIGINS: a comma-separated list of exact browser origins.

    - Unset or blank -> local development default.
    - Trailing slashes are stripped: browsers send `Origin` without one, and
      CORS matching is exact, so "http://localhost:3000/" would silently fail.
    - "*" is rejected: with credentialed CORS it would effectively allow
      every site to call the API.
    """

    if raw is None or not raw.strip():
        return list(DEFAULT_ALLOWED_ORIGINS)

    origins: List[str] = []
    for part in raw.split(","):
        origin = part.strip().rstrip("/")
        if not origin:
            continue
        if origin == "*":
            raise ValueError("ALLOWED_ORIGINS must list explicit origins, not '*'")
        if not origin.startswith(("http://", "https://")):
            raise ValueError(
                f"Invalid origin {origin!r} in ALLOWED_ORIGINS; "
                "expected e.g. https://example.com"
            )
        if origin not in origins:
            origins.append(origin)

    if not origins:
        raise ValueError("ALLOWED_ORIGINS is set but contains no origins")

    return origins


# Model used for the feed-audit interpretation. Kept at the model this project
# already used; set CLAUDE_MODEL to change it without a code change.
DEFAULT_CLAUDE_MODEL = "claude-sonnet-5"


def parse_claude_model(raw: Optional[str]) -> str:
    """CLAUDE_MODEL, or the default when unset/blank."""

    model = (raw or "").strip()
    return model or DEFAULT_CLAUDE_MODEL
