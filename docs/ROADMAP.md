# Algorithm Mirror — Roadmap

Progress against [`PROJECT_SPEC.md`](PROJECT_SPEC.md). Status reflects **verified** behavior: code read, tests run, or behavior probed. Details and evidence for every issue are in [`ARCHITECTURE.md` §3](ARCHITECTURE.md#3-audit-findings-and-status).

Legend: ✅ done · 🟡 partial · ❌ not started · 🐞 implemented but buggy

_Last updated: 2026-12-28, after M1.1 on `feature/m1.1-scoring-consistency`. Backend: 121/121 tests passing. Frontend: `tsc` clean, `eslint` 0 errors, production build OK, and a 26-check headless-browser workflow passing (run manually; not yet in the repo, see M1.2)._

---

## Phase status

| Phase | Status | Summary |
|---|---|---|
| 1 — Recommendation Trace & Interaction Impact | 🟡 → nearly ✅ | Single scoring path, serve-time snapshots, edge cases, and tests done (M1.1). Remaining: frontend tests and component structure (M1.2). |
| 2 — Real video content | ❌ | 16 mock text posts in `catalog.py` |
| 3 — Behavioral signals | ❌ | Explicit actions only; `signals.py` is the extension point |
| 4 — Ranking pipeline & controls | ❌ | Single heuristic; stage functions exist but aren't configurable |
| 5 — Diversity, exploration, counterfactuals | 🟡/🐞 | Entropy audit measures liked tags only and misbehaves at small sample sizes (M1.3) |
| 6 — ML dataset & evaluation | ❌ | – |
| 7 — Learned neural recommender | ❌ | – |
| 8 — Neural explainability | ❌ | Exact tag contributions exist for the heuristic only |
| 9 — AI literacy & evaluation | ❌ | – |
| 10 — Deployment & documentation | 🟡 | README current; the backend now installs and starts from requirements; URLs still hard-coded |

### Phase 1 checklist

| Spec item | Status | Evidence |
|---|---|---|
| Centralize scoring so recommend and explanation share one implementation | ✅ | `recommender.py` is the only scoring code; `signals.py` the only weights. `test_every_component_uses_the_same_weight_table` |
| Trace explains the post actually served, using its original snapshot | ✅ | `/recommend` returns `trace`; the UI renders it, never calls `/trace`. Property tests on normal and shuffled catalogs: `served.next_post == trace.selected == candidates[0]`, and `/trace` recomputation equals the snapshot. Browser check: the "served" badge is always on the on-screen post. |
| Distinguish historical explanation from future ranking prediction | ✅ | "Ranking when this post was served" (historical, served post marked) vs. Interaction Impact (before/after). Forward-looking previews are deliberately deferred to Phases 4–5 (ARCHITECTURE §2.4). |
| Before/after profile change after an interaction | ✅ | `build_interaction_impact.profile_changes` |
| Compare future candidate scores and ranks before and after | ✅ | `candidate_changes`; `test_impact_reports_rank_movement` |
| Identical candidate pool for the comparison | ✅ | `test_impact_uses_identical_pool_before_and_after` |
| Handle ties, negative scores, empty histories, exhausted feeds | ✅ | Unit and API tests for each; browser checks for cold-start and exhausted UI states |
| Deterministic tests | ✅ | 121 backend tests, including a 63-session golden regression against the pre-refactor recommender |

**Acceptance criterion** ("users can observe the complete causal chain from an interaction to a profile update to a changed recommendation ranking"): **met** for the deterministic recommender. Verified in the browser: Like "Why cities should build more trains" → urbanism/transportation/policy 0→2 → "Why Boston keeps redesigning its streets" moves ↑7 and is served, with the snapshot naming it.

---

## Milestones

### M1.1 — One scoring path, and a trace of the served recommendation ✅ *complete (pending review and merge)*

- `signals.py` (single read-only weight table) and `recommender.py` (single ranking implementation, `(-score, post_id)` order on unrounded scores, `SCORING_VERSION`).
- `catalog.py` extracted from `main.py`.
- `/recommend` returns its serve-time trace snapshot; `/trace` uses the same function.
- 422 validation for unknown actions, unknown posts, and duplicates; `title` optional everywhere.
- UI: snapshot-based trace, cold-start trace, exhausted-feed impact, no double-recording on failure, relabeled serve-time ranking with "served" marker, catalog size from the API, audit error visibility fix, 0 lint errors.
- `langchain-anthropic` added to requirements (the backend previously couldn't start from a clean install); `requirements-dev.txt` and `pytest.ini` added.
- Tests: 9 → 121 backend tests. Golden-sequence regression; mutation-checked tie-break and no-rounding guards.

### M1.2 — Frontend structure and test harness *(next)*

- Split `page.tsx` into `UserModel`, `RecommendationTrace`, `InteractionImpact`, `CandidateRanking`, and `FeedAudit` components, plus `lib/api.ts` (typed client, `NEXT_PUBLIC_API_URL`) and `types.ts`.
- Add Vitest + React Testing Library: component tests for cold-start, normal, exhausted, and error states.
- Turn the M1.1 browser workflow into a committed Playwright smoke test (or document it as a manual script).
- Guard the audit against stale responses; fix action-button overflow at mobile widths.
- Read the CORS origin from an environment variable.

### M1.3 — Feed Audit correctness and Claude consolidation *(planned; Phase 5 groundwork)*

- Rename the current metric honestly ("liked-topic diversity") and add an exposure distribution (what was served).
- Return "insufficient data" below a minimum sample size; stop presenting concentration as independent of diversity.
- Make `narrowing_level` a deterministic threshold that Claude explains.
- Return metrics even when the LLM fails.
- Remove the dead `/explain` endpoint and its retired model; make the model ID configurable.

### Later milestones (from spec phases)

- **Phase 2:** Verify TikTok Embed Player docs and terms, add a `TikTokPlayer` component, extend `catalog.py` to video metadata with mock fallback (3 embeds, then about 40).
- **Phase 3:** Event schema with timestamps, playback telemetry, configurable feedback weighting in `signals.py`, and SQLite recommendation-event log storing the existing snapshot shape.
- **Phase 4 onward:** As specified.

---

## Housekeeping backlog

- Delete or archive the stale remote branches `feature/feed-audit` (unrelated history) and `feature/recommendation-trace` (editor config only). Requires owner approval.
- `docs/recommendation-research.md` is empty. Populate it with the spec's evidence taxonomy (platform docs / published research / design choices / measured results).
- Add CI (pytest, tsc, eslint, build) after M1.2.
- `anyio`'s pytest plugin emits a `PytestRemovedIn10Warning` under pytest 9 (third-party; harmless until pytest 10).
