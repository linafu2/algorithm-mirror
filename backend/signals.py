"""
Behavioral signal definitions: the single source of truth.

Every component that turns user behavior into numbers (recommender,
recommendation trace, interaction impact, feed audit) imports from here,
so they can never silently disagree about what an action means.

The weights are experimental design choices for this simulation.
They are NOT TikTok's (or any platform's) actual ranking weights.
"""

from types import MappingProxyType
from typing import Literal, Mapping, get_args

# Explicit feedback actions a user can take in the feed.
# Used directly as a Pydantic field type, so the API rejects anything else.
ActionType = Literal["like", "skip", "not_interested"]

ACTION_TYPES: tuple[str, ...] = get_args(ActionType)

# Read-only so no module can mutate the shared weights at runtime.
ACTION_WEIGHTS: Mapping[str, float] = MappingProxyType({
    "like": 2.0,
    "skip": -0.5,
    "not_interested": -2.0,
})

if set(ACTION_WEIGHTS) != set(ACTION_TYPES):  # pragma: no cover - import-time guard
    raise RuntimeError("ACTION_WEIGHTS must define exactly one weight per ActionType")


def action_weight(action: str) -> float:
    """Return the profile weight for an action, failing loudly on unknown actions."""

    try:
        return ACTION_WEIGHTS[action]
    except KeyError:
        raise ValueError(
            f"Unknown action {action!r}; expected one of {ACTION_TYPES}"
        ) from None
