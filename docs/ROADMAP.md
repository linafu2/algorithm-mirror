# Algorithm Mirror — Roadmap

Progress against [`PROJECT_SPEC.md`](PROJECT_SPEC.md). Status reflects **verified** behavior: code read, tests run, or behavior probed. Details and evidence for every issue are in [`ARCHITECTURE.md` §3](ARCHITECTURE.md#3-audit-findings-and-status).

Legend: ✅ done · 🟡 partial · ❌ not started · 🐞 implemented but buggy

_Last updated: 2026-12-28, after M1.2 on `feature/m1.2-frontend-structure` (stacked on M1.1). Backend: 131/131 pytest. Frontend: 40/40 Vitest, 6/6 Playwright end-to-end, `tsc` clean, `eslint` 0 errors, production build OK with no warnings._

---

## Phase status

| Phase | Status | Summary |
|---|---|---|
| 1 — Recommendation Trace & Interaction Impact | ✅ | Single scoring path and serve-time snapshots (M1.1); componentized UI with unit, integration, and end-to-end tests (M1.2) |
| 2 — Real video content | ❌ | 16 mock text posts in `catalog.py` |
| 3 — Behavioral signals | ❌ | Explicit actions only; `signals.py` is the extension point |
| 4 — Ranking pipeline & controls | ❌ | Single heuristic; stage functions exist but aren't configurable |
| 5 — Diversity, exploration, counterfactuals | 🟡/🐞 | Entropy audit measures liked tags only and misbehaves at small sample sizes (M1.3) |
| 6 — ML dataset & evaluation | ❌ | – |
| 7 — Learned neural recommender | ❌ | – |
| 8 — Neural explainability | ❌ | Exact tag contributions exist for the heuristic only |
| 9 — AI literacy & evaluation | ❌ | – |
| 10 — Deployment & documentation | 🟡 | README current; clean install works; API URL and CORS origins configurable by environment. No deployment config, CI, or privacy disclosures yet. |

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
| Deterministic tests | ✅ | Backend: 131, including a 63-session golden regression. Frontend: 40 Vitest tests and a 6-test Playwright suite, with key guards mutation-checked. |

**Acceptance criterion** ("users can observe the complete causal chain from an interaction to a profile update to a changed recommendation ranking"): **met** for the deterministic recommender. Verified in the browser: Like "Why cities should build more trains" → urbanism/transportation/policy 0→2 → "Why Boston keeps redesigning its streets" moves ↑7 and is served, with the snapshot naming it.

---

## Milestones

### M1.1 — One scoring path, and a trace of the served recommendation ✅ *complete (committed on its branch; pending merge)*

- `signals.py` (single read-only weight table) and `recommender.py` (single ranking implementation, `(-score, post_id)` order on unrounded scores, `SCORING_VERSION`).
- `catalog.py` extracted from `main.py`.
- `/recommend` returns its serve-time trace snapshot; `/trace` uses the same function.
- 422 validation for unknown actions, unknown posts, and duplicates; `title` optional everywhere.
- UI: snapshot-based trace, cold-start trace, exhausted-feed impact, no double-recording on failure, relabeled serve-time ranking with "served" marker, catalog size from the API, audit error visibility fix, 0 lint errors.
- `langchain-anthropic` added to requirements (the backend previously couldn't start from a clean install); `requirements-dev.txt` and `pytest.ini` added.
- Tests: 9 → 121 backend tests. Golden-sequence regression; mutation-checked tie-break and no-rounding guards.

### M1.2 — Frontend structure and test harness ✅ *complete (pending review)*

- `page.tsx` (~860 lines) is now a ~50-line layout. `hooks/useFeedSession` and `hooks/useFeedAudit` own state; `components/` has 8 presentational components; `lib/api.ts` is a typed client (`NEXT_PUBLIC_API_URL`); `lib/types.ts` holds the backend contract types.
- Stale audit responses can't be shown (results keyed by history length); the Deep dive panel resets whenever a new post is served.
- Action buttons wrap at narrow widths, verified at 320px (WCAG Reflow).
- Backend: `ALLOWED_ORIGINS` (validated; `*` rejected) in a new `config.py`.
- Tooling: Vitest + Testing Library (40 tests), Playwright (6 tests; starts both servers; `/audit` mocked), `@types/node` aligned to Node 24, `turbopack.root` pinned.
- Labelled regions (`aria-label`), `role="alert"` for errors, `aria-pressed` on view toggles, `aria-current` on the served row.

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
- Add CI running pytest, `npm test`, `tsc`, `eslint`, `next build`, and Playwright. All of these now run locally from documented commands.
- `anyio`'s pytest plugin emits a `PytestRemovedIn10Warning` under pytest 9 (third-party; harmless until pytest 10).
