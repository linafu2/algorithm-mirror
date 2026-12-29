# Algorithm Mirror — Architecture

This document describes the architecture **as it exists today**, the known problems with it, and the direction it is moving toward under [`PROJECT_SPEC.md`](PROJECT_SPEC.md). Update it whenever an architectural decision changes.

_State described: branch `feature/m1.1-scoring-consistency` (Milestone M1.1). The original audit findings for `main` @ `a1219ac` are kept in §3, each marked as resolved or open._

---

## 1. Current system at a glance

```
┌──────────────────────────── frontend (Next.js 16 / React 19) ────────────────────────────┐
│ app/page.tsx  (single client component; all state in useState)                           │
│                                                                                          │
│  interactions[] ──► POST /recommend ──► { next_post, profile, reason, trace, catalog_size } │
│                                          │                                               │
│                        applyRecommendation() sets post + sidebar + trace snapshot        │
│                        atomically, from ONE response                                     │
│  "Trace this recommendation" ─► renders the stored snapshot (no request)                 │
│  "Audit my algorithm"        ─► POST /audit ─► metrics + Claude interpretation           │
└───────────────────────────────────────────────┬──────────────────────────────────────────┘
                                                │ JSON over HTTP (localhost:8000)
┌───────────────────────────────────── backend (FastAPI) ──────────────────────────────────┐
│ main.py         routes + Pydantic schemas + validate_interactions (422 on bad history)   │
│ catalog.py      POSTS (16 mock posts)                                                    │
│ signals.py      ActionType, ACTION_WEIGHTS (read-only), action_weight()  ◄── single source│
│ recommender.py  build_profile → eligible_posts → rank_candidates → recommend()           │
│                 ScoredCandidate (TypedDict), Recommendation (frozen dataclass),          │
│                 ranking_key = (-score, post_id), SCORING_VERSION = "tag-affinity-v1"     │
│ rec_trace.py    build_recommendation_trace (serve-time snapshot), build_reason,          │
│                 build_interaction_impact; rounding for display happens only here         │
│ audit.py        topic distribution + normalized entropy (weights from signals.py)        │
│ llm.py          LangChain ChatAnthropic("claude-sonnet-5") → FeedAudit (Pydantic)        │
└──────────────────────────────────────────────────────────────────────────────────────────┘
```

### Dependency direction

```
signals ◄── recommender ◄── rec_trace ◄── main ──► audit ──► signals
                                           │
                              catalog ◄────┤
                                 llm ◄─────┘
```

Lower layers never import upper ones. `recommender` knows nothing about HTTP or display formatting, `rec_trace` contains no scoring logic, and `main` contains neither.

### Recommendation model

The recommender is a transparent, content-based heuristic. All of it lives in `recommender.py`:

- `profile[tag] = Σ action_weight(action)` over every interacted post carrying `tag`.
- Weights are `like +2`, `skip −0.5`, `not_interested −2`. These are experimental assumptions, not platform weights.
- `score(post) = Σ profile[tag]` over the post's tags.
- Eligibility: posts not yet interacted with. Ranking order: `(-score, post_id)`. Selected post: the first in that ranking.
- Scores are heuristic affinities, **not probabilities**.

### Endpoints

| Endpoint | Request body | Implementation | Used by UI |
|---|---|---|---|
| `GET /posts` | – | returns `POSTS` | no |
| `POST /recommend` | `[{post_id, action, title?}]` | `build_recommendation_trace` → response includes `trace` | yes (feed, sidebar, trace) |
| `POST /trace` | `{interactions: [...]}` | same function; for the same history it returns the same payload as `/recommend`'s `trace` | no (compatibility/debugging) |
| `POST /audit` | `{interactions: [...]}` | `build_feed_metrics` + `generate_feed_audit` | yes |
| `POST /explain` | `{profile, recent_interactions}` | raw `anthropic` SDK, retired model `claude-sonnet-4-5` | **no** (dead code, scheduled for M1.3) |

All three interaction endpoints share `validate_interactions`. A request gets HTTP 422 if any of these hold: the action is not a valid `ActionType`, a `post_id` is not in the catalog, or the same post appears twice.

---

## 2. Key design decisions (M1.1)

### 2.1 One scoring path; explanations are computed in the same pass as the decision

Before M1.1, `/recommend` and `/trace` each had their own profile and ranking code. They agreed only because `POSTS` happened to be sorted by id. Now `/recommend` calls `build_recommendation_trace`, which calls `recommender.recommend()`. The served post is read from `trace["selected"]`, so "the post we explain" and "the post we serve" are **the same object by construction**, not two computations that are expected to match.

### 2.2 Snapshot transported to the client instead of stored on the server

The spec asks that a trace explain the served post "using its original state snapshot". We satisfy this by returning the snapshot in the `/recommend` response. The frontend keeps it next to `currentPost`, and both are set by a single `applyRecommendation(data)` call.

- **Why not store snapshots server-side yet?** The backend is stateless: the client owns the interaction history, and every result is a pure function of `(history, catalog)`. A database would add sessions, IDs, retention and cleanup without improving correctness for this milestone. The spec's "store recommendation events with model version, ranking configuration, candidate scores, and state snapshot" is planned for when persistence is introduced (Phase 3/10). The snapshot already carries `scoring_version` and `interaction_count`, so it can be stored as-is later.
- **Side effect:** the old stale-trace race disappears. The UI no longer calls `/trace`, so no late response can be rendered next to a newer post.

### 2.3 Deterministic total order on unrounded scores

`ranking_key = (-score, post_id)` gives a total order that is independent of catalog order. Scores are sorted **before** any rounding: `score_post` returns raw floats, and `rec_trace._round` is applied only to the display payload. Today every score is a multiple of 0.5, so rounding would not change anything yet. It will matter once Phase 3 adds continuous implicit-feedback weights. `test_ranking_sorts_on_unrounded_scores` guards this, and a mutation test showed the test fails if rounding is moved before the sort.

### 2.4 Historical explanation vs. future prediction

The serve-time ranking (`trace.candidates`) is labeled in the UI as **"Ranking when this post was served"**, with the served post marked. It is a record of a past decision, not a forecast, because the next post depends on the user's next action. Interaction Impact remains the "what changed" view: profile delta, plus score and rank deltas on an identical remaining pool. A true future-ranking **prediction** ("what would you see if you liked this?") is a counterfactual preview. The spec places that under Phases 4–5, so it is intentionally not built here.

### 2.5 Strict signals at the core, validation at the edge

`signals.action_weight` raises `ValueError` on an unknown action. Previously an unknown action silently weighted 0 while the post still counted as "seen". `ACTION_WEIGHTS` is a read-only `MappingProxyType`, and an import-time check makes sure every `ActionType` has exactly one weight. The API rejects malformed histories with 422 before they reach the core. The core still skips unknown post ids, which keeps the functions total for internal callers such as future counterfactual tools.

### 2.6 Failed requests never mutate client state

`fetchRecommendation` is a pure request function and has no state setters. `handleAction` commits the new interaction only after the backend accepts it. Before this change, a failed request left the interaction recorded while the feed didn't advance, so a retry recorded the same post twice.

### 2.7 Behavior preservation is proven, not assumed

`tests/fixtures/golden_sequences.json` records the posts served by the **pre-refactor** `/recommend` (on `main` @ `a1219ac`) for 63 sessions: all-like, all-skip, all-not-interested, and 60 seeded random sessions, each played to exhaustion. `test_api.py` replays them against the new code: same served posts, same scores, same final profiles. Any intentional ranking change must regenerate the fixture and bump `SCORING_VERSION`.

---

## 3. Audit findings and status

| # | Finding (audit of `main` @ `a1219ac`) | Status |
|---|---|---|
| 3.1 | `ACTION_WEIGHTS` defined 3×, `build_profile` 2×, two ranking implementations with different tie-breaks; trace agreed with serving only by catalog order | ✅ Resolved: `signals.py` + `recommender.py`; property tests on a shuffled catalog |
| 3.1b | Rounding before sorting (latent divergence under continuous weights) | ✅ Resolved (§2.3) |
| 3.2 | Trace recomputed rather than snapshotted; stale-response race; "Future candidate ranking" mislabeled | ✅ Resolved (§2.2, §2.4) |
| 3.3a | Cold-start post could not be traced | ✅ Resolved |
| 3.3b | Exhausted feed hid the last interaction's impact | ✅ Resolved (empty re-rank list explained) |
| 3.3c | Failed `/recommend` double-recorded a post | ✅ Resolved (§2.6) |
| 3.3d | Unknown actions / unknown posts / duplicates accepted silently; inconsistent request schemas | ✅ Resolved: 422 via `validate_interactions`; `title` optional everywhere |
| 3.3e | Audit error hidden when the trace panel was open (found during E2E verification) | ✅ Resolved |
| 3.4 | Feed Audit measures liked-tag diversity only (labeled "feed diversity"); 1 like = 100% diverse; no-evidence sessions score 100 concentration; concentration = 100 − diversity; `narrowing_level` chosen by the LLM | ⏳ Open, planned for M1.3. Audit now uses the shared weights, but the metric definitions are unchanged. |
| 3.5a | Backend could not start from `requirements.txt` (`langchain-anthropic` missing) | ✅ Resolved: pinned `langchain-anthropic==1.5.1`, which resolves against the existing `anthropic==0.116.0` pin |
| 3.5b | Two Claude stacks; `/explain` uses a model retired 2026-11-30; `llm.py` uses previous-generation `claude-sonnet-5` | ⏳ Open (M1.3) |
| 3.5c | `/audit` returns 502 and drops deterministic metrics when the LLM fails | ⏳ Open (M1.3) |
| 3.6a | `page.tsx` monolith, no components or frontend tests | ⏳ Open (M1.2) |
| 3.6b | 4 ESLint errors | ✅ Resolved (0 errors) |
| 3.6c | Hard-coded API URL and CORS origin | ⏳ Open (M1.2); the hard-coded "of 16" was resolved via `catalog_size` |
| 3.6d | No `pytest` in requirements, `PYTHONPATH` needed | ✅ Resolved: `requirements-dev.txt`, `pytest.ini` |
| 3.6e | Stale remote branches | ⏳ Open (needs owner approval) |
| new | Audit request can still arrive after a newer action (stale response) | ⏳ Open (M1.2) |
| new | Like/Skip/Not interested buttons overflow the card at ~390px width (pre-existing) | ⏳ Open (M1.2) |

---

## 4. Target architecture

The target is a **modular monolith** (per spec). Modules are introduced only when a milestone needs them.

```
backend/
  catalog.py      ✅ content library (mock now; curated video metadata in Phase 2)
  signals.py      ✅ action types + weights; extended with implicit signals and a
                     configurable feedback-weighting function in Phase 3
  recommender.py  ✅ profile → eligibility → scoring → ranking → selection;
                     explicit configurable stages in Phase 4
  rec_trace.py    ✅ explanation builders consuming recommender output
  audit.py           deterministic analytics (metric redesign in M1.3/Phase 5)
  llm.py             Claude interpretation layer only (consolidation in M1.3)
  main.py         ✅ thin routes + schemas + validation
frontend/app/
  components/        VideoFeed, UserModel, RecommendationTrace, InteractionImpact,
                     CandidateRanking, FeedAudit, … (M1.2)
  lib/api.ts, types.ts  typed API client + env-configured base URL (M1.2)
```

### Decision log

| # | Decision | Status | Rationale |
|---|---|---|---|
| D1 | One scoring implementation shared by `/recommend`, trace, impact, and audit weights | ✅ M1.1 | Explanations must describe the code that served the recommendation |
| D2 | Total order `(-score, post_id)` on unrounded scores; round only for display | ✅ M1.1 | Catalog-order independent; safe under continuous weights |
| D3 | `/recommend` returns its own trace snapshot; the UI renders it instead of recomputing | ✅ M1.1 | Spec "original state snapshot" without persistence (see §2.2 for the deviation) |
| D4 | Stay stateless until a milestone needs server state; then SQLite with `scoring_version`, config, and candidate scores | Deferred | Pure functions keep counterfactuals and tests simple |
| D5 | Validate actions (`Literal`), post existence, and uniqueness at the API edge; strict `action_weight` in the core | ✅ M1.1 | Malformed histories previously corrupted state silently |
| D6 | Deterministic audit metrics always returned; LLM section may be `null` with a reason | Planned (M1.3) | Graceful degradation |
| D7 | One Claude client with a configurable model ID; remove dead `/explain` | Planned (M1.3) | Removes the retired model; one place to change models |
| D8 | Heuristic scores labeled "score", never "probability", until learned models exist | Standing | The UI now states "heuristic affinity score, not a probability" |
| D9 | Golden-sequence regression fixture guards served behavior across refactors | ✅ M1.1 | Refactors must be provably behavior-preserving |
