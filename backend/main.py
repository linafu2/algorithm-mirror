import os
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

import anthropic
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from audit import build_feed_metrics
from catalog import POSTS
from config import parse_allowed_origins
from llm import generate_feed_audit
from rec_trace import build_recommendation_trace
from signals import ActionType

app = FastAPI()

app.add_middleware(
    CORSMiddleware,
    # Comma-separated exact origins; defaults to http://localhost:3000.
    allow_origins=parse_allowed_origins(os.getenv("ALLOWED_ORIGINS")),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_key = os.getenv("ANTHROPIC_API_KEY")
client = anthropic.Anthropic(api_key=api_key) if api_key else None


class Interaction(BaseModel):
    """One explicit feedback event. Unknown actions are rejected with 422."""

    post_id: int
    action: ActionType
    title: Optional[str] = None  # display-only; never used for scoring


class InteractionRequest(BaseModel):
    interactions: List[Interaction]


class ExplainRequest(BaseModel):
    profile: Dict[str, float]
    recent_interactions: List[Dict[str, Any]]


def validate_interactions(interactions: List[Interaction]) -> List[Dict[str, Any]]:
    """
    Reject histories the recommender cannot represent faithfully, and
    convert them to plain dicts for the recommendation/analytics modules.

    - every post_id must exist in the catalog;
    - a post can be interacted with at most once (it is never served twice),
      so a duplicate indicates a client bug that would double-count signals.
    """

    known_ids = {post["id"] for post in POSTS}
    unknown = sorted({i.post_id for i in interactions} - known_ids)
    duplicates = sorted(
        post_id
        for post_id, count in Counter(i.post_id for i in interactions).items()
        if count > 1
    )

    errors = []
    if unknown:
        errors.append(f"Unknown post_id(s): {unknown}")
    if duplicates:
        errors.append(f"Duplicate interactions for post_id(s): {duplicates}")
    if errors:
        raise HTTPException(status_code=422, detail="; ".join(errors))

    return [interaction.model_dump() for interaction in interactions]


def fallback_explanation(req: ExplainRequest) -> str:
    if not req.profile:
        return (
            "You have not interacted with any posts yet, so the feed is still in cold-start mode. "
            "The algorithm has not formed a profile. Like a few posts you enjoy, skip ones you do not, "
            "and use Not interested for topics you want to avoid. "
            "This is a simplified simulation, not TikTok's actual algorithm."
        )

    top_tags = sorted(req.profile.items(), key=lambda item: item[1], reverse=True)[:3]
    top_summary = ", ".join(f"{tag} ({score:+.1f})" for tag, score in top_tags)

    recent = req.recent_interactions[-3:]
    if recent:
        behavior = "; ".join(
            f'{"liked" if i.get("action") == "like" else i.get("action", "interacted with").replace("_", " ")} '
            f'"{i.get("title", "a post")}"'
            for i in recent
        )
    else:
        behavior = "your recent clicks"

    return (
        f"The algorithm currently weights {top_summary} highest in your visible profile. "
        f"That profile was shaped by {behavior}. "
        "If you keep reinforcing the same tags, the feed will narrow toward similar content. "
        "Try liking posts from different tags to rebalance what you see. "
        "This is a simplified simulation, not TikTok's actual algorithm."
    )


@app.get("/posts")
def get_posts():
    return POSTS


@app.post("/recommend")
def recommend(interactions: List[Interaction]):
    """
    Serve the next post AND the trace that explains it, computed in one pass.

    The frontend displays this snapshot when the user asks "why?", so the
    explanation always describes the post that was actually served.
    """

    trace = build_recommendation_trace(
        validate_interactions(interactions),
        POSTS,
    )

    selected = trace["selected"]
    next_post = (
        next(post for post in POSTS if post["id"] == selected["post_id"])
        if selected
        else None
    )

    return {
        "next_post": next_post,
        "profile": trace["profile"],
        "reason": trace["reason"],
        "trace": trace,
        "catalog_size": len(POSTS),
    }


@app.post("/explain")
def explain(req: ExplainRequest):
    if not client:
        return {"explanation": fallback_explanation(req)}

    prompt = f"""
You are explaining a transparent recommendation algorithm to a user.

The app is called Algorithm Mirror. It shows users how their likes, skips, and not-interested clicks change their recommendation profile.

Current inferred user profile:
{req.profile}

Recent interactions:
{req.recent_interactions}

Write a concise explanation in 4-6 sentences:
1. What the algorithm currently thinks the user is interested in.
2. Which behaviors shaped that conclusion.
3. Whether the feed may be narrowing.
4. One suggestion for how the user could rebalance the feed.
Be honest that this is a simplified simulation, not TikTok's actual algorithm.
"""

    try:
        message = client.messages.create(
            model="claude-sonnet-4-5",
            max_tokens=300,
            messages=[{"role": "user", "content": prompt}],
        )
        return {"explanation": message.content[0].text}
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Claude request failed: {exc}",
        ) from exc


@app.post("/audit")
def audit_feed(req: InteractionRequest):
    interactions = validate_interactions(req.interactions)

    metrics = build_feed_metrics(
        interactions,
        POSTS,
    )

    recent_interactions = interactions[-10:]

    try:
        ai_audit = generate_feed_audit(
            metrics=metrics,
            recent_interactions=recent_interactions,
        )
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail=f"Feed audit failed: {exc}",
        ) from exc

    return {
        "metrics": metrics,
        "ai_analysis": ai_audit.model_dump(),
    }


@app.post("/trace")
def trace_recommendation(req: InteractionRequest):
    """
    Recompute the trace for a given history. Kept for API compatibility and
    debugging; uses exactly the same function as /recommend, so for the same
    history it returns an identical payload. The UI uses the snapshot that
    /recommend returned instead of calling this.
    """

    return build_recommendation_trace(
        validate_interactions(req.interactions),
        POSTS,
    )
