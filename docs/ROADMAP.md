# Algorithm Mirror — Roadmap

Progress against [`PROJECT_SPEC.md`](PROJECT_SPEC.md). Status reflects **verified** behavior: code read, tests run, or behavior probed. Details and evidence for every issue are in [`ARCHITECTURE.md` §3](ARCHITECTURE.md#3-audit-findings-and-status).

Legend: ✅ done · 🟡 partial · ❌ not started · 🐞 implemented but buggy

_Last updated: 2026-12-28, after M1.4 on `feature/m1.4-ci` (stacked on M1.3 → M1.2 → M1.1). CI workflow verified locally; its first run on GitHub Actions is pending a push. Backend: 165/165 pytest. Frontend: 47/47 Vitest, 7/7 Playwright end-to-end, `tsc` clean, `eslint` 0 errors, production build OK with no warnings._

---

## Phase status

| Phase | Status | Summary |
|---|---|---|
| 1 — Recommendation Trace & Interaction Impact | ✅ | Single scoring path and serve-time snapshots (M1.1); componentized UI with unit, integration, and end-to-end tests (M1.2) |
| 2 — Real video content | ❌ | 16 mock text posts in `catalog.py` |
| 3 — Behavioral signals | ❌ | Explicit actions only; `signals.py` is the extension point |
| 4 — Ranking pipeline & controls | ❌ | Single heuristic; stage functions exist but aren't configurable |
| 5 — Diversity, exploration, counterfactuals | 🟡 | Audit groundwork done (M1.3): exposure vs liked distributions, effective topics, null-model narrowing with sample-size guards. Not started: repetition, coverage, trends over time, exploration, counterfactuals |
| 6 — ML dataset & evaluation | ❌ | – |
| 7 — Learned neural recommender | ❌ | – |
| 8 — Neural explainability | ❌ | Exact tag contributions exist for the heuristic only |
| 9 — AI literacy & evaluation | ❌ | – |
| 10 — Deployment & documentation | 🟡 | README current; clean install works; API URL and CORS origins configurable by environment; CI workflow for every check (M1.4, first hosted run pending). No deployment config or privacy disclosures yet. |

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
| Deterministic tests | ✅ | Backend: 165, including a 63-session golden regression. Frontend: 47 Vitest tests and a 7-test Playwright suite, with key guards mutation-checked. |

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

### M1.3 — Feed Audit correctness and Claude consolidation ✅ *complete (pending review; Phase 5 groundwork)*

- `audit.py`: separate **exposure** (shown) and **liked** (positive weight in `signals.py`) distributions, each post counted once; spread as **effective number of topics**; concentration score dropped (it was 100 − diversity).
- Summary statistics withheld below 5 exposures / 3 likes, with reasons. Limitations returned by the API and shown in the UI.
- **Narrowing** decided deterministically: percentile against 2,000 seeded random feeds of the same length (high ≥ 90, moderate ≥ 70; about 10% / 30% false-positive rate, tested). Not measured above 75% of the catalog. Claude explains the level and can no longer set it.
- `/audit` always returns metrics (HTTP 200) with `ai_status` `ok` / `not_configured` / `failed`; errors logged server-side, never leaked.
- `/explain` and its retired model removed; one Claude client; `CLAUDE_MODEL` (default `claude-sonnet-5`), 30 s timeout, 2 retries.
- Frontend: redesigned `FeedAudit` (narrowing headline with plain-language comparison; showed vs liked side by side; Claude section or status notice; method and limitations behind a disclosure). Verified at 1280px and 320px.
- Tests: backend 131 → 165 (calibration, guards, degradation paths, hermetic key handling); Vitest 40 → 47; Playwright 6 → 7, and the real `/audit` metrics are now exercised end to end.

### M1.4 — Continuous integration 🟡 *complete locally; first GitHub Actions run pending a push*

- `.github/workflows/ci.yml`, with three jobs:
  - backend `pytest` on Python 3.10 and 3.14 (3.15 excluded: the pinned `jiter` has no 3.15 wheels);
  - frontend `typecheck` / `lint` / `test` / `build` on Node 24;
  - Playwright end-to-end, run only if both pass, uploading traces on failure.
- Read-only token, no secrets, superseded runs cancelled, per-job timeouts, pip and npm caches.
- `npm run typecheck` script; Playwright `forbidOnly` and GitHub annotations in CI.
- README documents the runtime versions and what CI runs.
- Verified locally:
  - `actionlint` reports no errors;
  - every job's commands pass in a fresh clone with fresh Python 3.10 / 3.13 / 3.14 venvs and `npm ci` (165 pytest per version, 47 Vitest, 7 Playwright in CI mode);
  - a committed `test.only` fails the run.
- Not yet verified: a run on GitHub's Ubuntu runners. The lockfile contains the needed Linux native packages, but only a hosted run proves it.

### Later milestones (from spec phases)

- **Phase 2:** Verify TikTok Embed Player docs and terms, add a `TikTokPlayer` component, extend `catalog.py` to video metadata with mock fallback (3 embeds, then about 40).
- **Phase 3:** Event schema with timestamps, playback telemetry, configurable feedback weighting in `signals.py`, and SQLite recommendation-event log storing the existing snapshot shape.
- **Phase 4 onward:** As specified.

---

## Housekeeping backlog

- Delete or archive the stale remote branches `feature/feed-audit` (unrelated history) and `feature/recommendation-trace` (editor config only). Requires owner approval.
- `docs/recommendation-research.md` is empty. Populate it with the spec's evidence taxonomy (platform docs / published research / design choices / measured results).
- Python 3.15 support: upgrade the `anthropic` / `langchain-anthropic` / `jiter` pins (newer jiter drops 3.10, so the supported range shifts).
- After the first green CI run on `main`, require the three CI jobs in branch protection (a repository setting; owner action).
- `anyio`'s pytest plugin emits a `PytestRemovedIn10Warning` under pytest 9 (third-party; harmless until pytest 10).
