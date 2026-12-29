"""
Claude interpretation layer for the feed audit.

Claude receives deterministic metrics (audit.py) and explains them in plain
language. It does not compute, choose, or modify any number or label: the
narrowing level, for example, is decided by audit.py and passed in.

Failures never hide the metrics: interpret_feed() always returns a status
("ok", "not_configured", or "failed") instead of raising.
"""

import json
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Literal, Optional, TypedDict

from dotenv import load_dotenv
from pydantic import BaseModel, Field

from config import parse_claude_model

load_dotenv(Path(__file__).resolve().parent / ".env")

logger = logging.getLogger(__name__)

REQUEST_TIMEOUT_SECONDS = 30
MAX_RETRIES = 2
MAX_OUTPUT_TOKENS = 1024


class FeedAudit(BaseModel):
    summary: str = Field(
        description=(
            "Two or three sentences explaining what the recommender showed and "
            "what the user liked, using only the supplied metrics."
        )
    )

    dominant_patterns: List[str] = Field(
        description=(
            "Two or three patterns visible in the supplied metrics. Quote numbers "
            "exactly as given; never compute new ones."
        )
    )

    user_reflection: str = Field(
        description=(
            "One question that helps the user reflect on whether the feed reflects "
            "or reinforces their preferences."
        )
    )

    suggested_action: str = Field(
        description="One concrete action the user could take to change the simulated feed."
    )


AIStatus = Literal["ok", "not_configured", "failed"]


class FeedInterpretation(TypedDict):
    status: AIStatus
    analysis: Optional[Dict[str, Any]]
    message: Optional[str]
    model: str


def configured_model() -> str:
    return parse_claude_model(os.getenv("CLAUDE_MODEL"))


def is_configured() -> bool:
    return bool(os.getenv("ANTHROPIC_API_KEY", "").strip())


@lru_cache(maxsize=4)
def _structured_model(model: str):
    # Imported lazily so the app (and its tests) start without touching
    # LangChain until an interpretation is actually requested.
    from langchain_anthropic import ChatAnthropic

    chat = ChatAnthropic(
        model=model,
        timeout=REQUEST_TIMEOUT_SECONDS,
        max_retries=MAX_RETRIES,
        max_tokens=MAX_OUTPUT_TOKENS,
    )
    return chat.with_structured_output(FeedAudit, method="json_schema")


def build_prompt(metrics: Dict[str, Any], recent_interactions: List[Dict[str, Any]]) -> str:
    recent = [
        {"title": i.get("title") or f"post {i['post_id']}", "action": i["action"]}
        for i in recent_interactions
    ]

    return f"""
You are the interpretation layer of Algorithm Mirror, an educational
simulation that shows how a simple, transparent recommender reacts to
likes, skips, and "not interested" clicks.

Algorithm Mirror is a SIMULATION. Never imply that:
- these are TikTok's or any real platform's signals or weights,
- you know the user's personality, beliefs, or real interests,
- the simulated profile is objectively correct.

The application computed these metrics deterministically (JSON):

{json.dumps(metrics, indent=2)}

How to read them:
- "exposure" is what the recommender SHOWED; "liked" is what the user liked.
  Keep them distinct: being shown a topic is not the same as liking it.
- "effective_topics" means "as varied as an even mix of that many topics",
  out of "catalog_topic_count" available topics. It is null when there is
  too little data; then say that, and do not estimate it.
- "narrowing.level" was decided by the application by comparing the user's
  exposure with random, non-personalized feeds of the same length.
  "more_varied_random_pct" is the percentage of those random feeds that were
  more varied than the user's. Treat the level as final. If it is null,
  explain the given "reason" instead of guessing.
- Respect the listed "limitations".

The user's most recent interactions (oldest first):

{json.dumps(recent, indent=2)}

Rules:
1. Treat the metrics as authoritative. Do not invent statistics or recompute numbers.
2. Describe patterns in behavior and recommendations; do not diagnose the user.
3. Distinguish observed behavior from inferred preference.
4. The purpose is algorithmic literacy, not judgment. Be concise and plain.
"""


def generate_feed_audit(
    metrics: Dict[str, Any],
    recent_interactions: List[Dict[str, Any]],
) -> FeedAudit:
    """Call Claude. Raises on any failure; callers should use interpret_feed()."""

    return _structured_model(configured_model()).invoke(
        build_prompt(metrics, recent_interactions)
    )


def interpret_feed(
    metrics: Dict[str, Any],
    recent_interactions: List[Dict[str, Any]],
) -> FeedInterpretation:
    """Interpretation with graceful degradation; never raises."""

    model = configured_model()

    if not is_configured():
        return {
            "status": "not_configured",
            "analysis": None,
            "message": "Claude interpretation is off because no ANTHROPIC_API_KEY is configured.",
            "model": model,
        }

    try:
        analysis = generate_feed_audit(metrics, recent_interactions)
    except Exception:  # network, auth, rate limit, schema: all degrade the same way
        logger.exception("Feed audit interpretation failed (model=%s)", model)
        return {
            "status": "failed",
            "analysis": None,
            "message": "Claude could not interpret this audit right now. The metrics are unaffected.",
            "model": model,
        }

    return {"status": "ok", "analysis": analysis.model_dump(), "message": None, "model": model}
