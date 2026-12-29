import os
from collections import Counter
from pathlib import Path
from typing import Any, Dict, List, Optional

from dotenv import load_dotenv

load_dotenv(Path(__file__).resolve().parent / ".env")

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from audit import build_feed_metrics
from catalog import POSTS
from config import parse_allowed_origins
from llm import interpret_feed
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

class Interaction(BaseModel):
    """One explicit feedback event. Unknown actions are rejected with 422."""

    post_id: int
    action: ActionType
    title: Optional[str] = None  # display-only; never used for scoring


class InteractionRequest(BaseModel):
    interactions: List[Interaction]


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


@app.post("/audit")
def audit_feed(req: InteractionRequest):
    """
    Deterministic feed metrics plus an optional Claude interpretation.

    The metrics never depend on Claude: if the interpretation is not
    configured or fails, the response is still 200 with the metrics and an
    ai_status explaining why ai_analysis is null. Exception details are
    logged server-side, never returned to the client.
    """

    interactions = validate_interactions(req.interactions)
    metrics = build_feed_metrics(interactions, POSTS)
    interpretation = interpret_feed(metrics, interactions[-10:])

    return {
        "metrics": metrics,
        "ai_analysis": interpretation["analysis"],
        "ai_status": interpretation["status"],
        "ai_message": interpretation["message"],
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
