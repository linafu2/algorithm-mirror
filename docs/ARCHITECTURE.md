# Algorithm Mirror — Architecture

This document describes the architecture **as it exists today**, the known problems with it, and the direction it is moving toward under [`PROJECT_SPEC.md`](PROJECT_SPEC.md). Update it whenever an architectural decision changes.

_State described: branch `feature/m2.1-tiktok-embeds` (M1.1–M1.4 merged; M2.1 in review). The original audit findings for `main` @ `a1219ac` are kept in §3, each marked as resolved or open._

---

## 1. Current system at a glance

```
┌──────────────────────────── frontend (Next.js 16 / React 19) ────────────────────────────┐
│ app/page.tsx            layout only: hooks → components                                  │
│ hooks/useFeedSession    interactions[], currentPost, servedTrace, act(action)            │
│   └─ POST /recommend ─► { next_post, profile, reason, trace, catalog_size }              │
│        applied atomically, from ONE response; history committed only on success         │
│ hooks/useFeedAudit      audit tagged with the history length it was computed for         │
│   └─ POST /audit ─► metrics + optional Claude interpretation (ai_status)                 │
│ components/             Feed, UserModel, RecommendationReason, DeepDive,                 │
│                         RecommendationTrace (ScoreBreakdown + InteractionImpact          │
│                         + CandidateRanking), FeedAudit: props in, markup out             │
│ lib/api.ts, types.ts    typed client (NEXT_PUBLIC_API_URL) + backend contract types      │
└───────────────────────────────────────────────┬──────────────────────────────────────────┘
                                                │ JSON over HTTP (CORS: ALLOWED_ORIGINS)
┌───────────────────────────────────── backend (FastAPI) ──────────────────────────────────┐
│ main.py         routes + Pydantic schemas + validate_interactions (422 on bad history)   │
│ config.py       parse_allowed_origins, parse_claude_model (env → validated config)       │
│ catalog.py      POSTS = 16 mock posts + validated TikTok video metadata (content/*.json) │
│ signals.py      ActionType, ACTION_WEIGHTS (read-only), action_weight()  ◄── single source│
│ recommender.py  build_profile → eligible_posts → rank_candidates → recommend()           │
│                 ScoredCandidate (TypedDict), Recommendation (frozen dataclass),          │
│                 ranking_key = (-score, post_id), SCORING_VERSION = "tag-affinity-v1"     │
│ rec_trace.py    build_recommendation_trace (serve-time snapshot), build_reason,          │
│                 build_interaction_impact; rounding for display happens only here         │
│ audit.py        exposure vs liked distributions, effective topics, narrowing null model  │
│ llm.py          interpret_feed: ChatAnthropic(CLAUDE_MODEL) → FeedAudit, never raises    │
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
| `POST /audit` | `{interactions: [...]}` | `build_feed_metrics` + `interpret_feed` → `{metrics, ai_analysis, ai_status, ai_message}`; 200 even when Claude is unavailable | yes |

All three interaction endpoints share `validate_interactions`. A request gets HTTP 422 if any of these hold: the action is not a valid `ActionType`, a `post_id` is not in the catalog, or the same post appears twice.

---

## 2. Key design decisions (M1.1–M2.1)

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

### 2.8 Frontend layering (M1.2)

```
app/page.tsx ──► hooks/ (state + requests) ──► lib/api.ts ──► fetch
      │
      └────────► components/ (pure presentation; typed props from lib/types.ts)
```

- **Components never fetch.** They take typed props and render. This is why every state (loading, cold start, normal, exhausted, error) can be tested by passing a fixture, with no network.
- **Hooks own state transitions.** `useFeedSession` is the only place that changes recommendation state. `useFeedAudit` is the only place that changes audit state.
- **`lib/types.ts` mirrors the backend contracts by hand.** Generating types from FastAPI's OpenAPI schema is the more robust long-term option. It was not adopted yet because it adds a build step and a code generator, which is more tooling than one small API needs. Revisit if the API grows.
- **Spec naming.** The spec lists `VideoFeed` and `VideoPlayer`. Posts are not videos yet, so the component is called `Feed`. Phase 2 adds the player and can rename it then. `DeepDive` and `RecommendationReason` are extra small components the spec does not name. `BehavioralSignals`, `AlgorithmControls`, `CounterfactualComparison` and `LiteracyAssessment` belong to later phases and are intentionally absent.

### 2.9 Stale audit results are impossible by construction (M1.2)

An audit result is stored together with `forCount`, the history length it was computed for. The history is append-only, so its length identifies it uniquely. At render time, `useFeedAudit` shows a result only if `forCount === interactions.length`.

- No effect or reset is needed after each action. An old result simply stops matching.
- A late response for an old history is stored but never shown. It also can't be mistaken for a "cached" answer for the new history; a regression test covers this exact case and fails if the derivation is removed.
- `AbortController` cancels superseded requests. That saves work, but correctness does not depend on it.

The same idea scopes the Deep dive panel: `page.tsx` renders `<DeepDive key={servedTrace.interaction_count}>`, so when a new post is served React remounts the panel with fresh state. An open trace can never outlive the post it explains. If an action fails, nothing new is served, so the panel (still accurate) stays open.

### 2.10 No guard for double clicks

The first version of M1.2 added a ref-based double-click guard. Mutation testing showed it could never matter: React applies a click's state updates (including `loadingAction`, which disables the buttons) before it processes the next click event. The guard was removed. The test "sends one request for a double click" stays as a specification of the behavior.

### 2.11 Test pyramid

| Layer | Tool | What it proves | Network |
|---|---|---|---|
| Backend unit + API | pytest + TestClient | Scoring, ordering, trace consistency, validation, config, golden regression, audit metrics and their calibration, Claude degradation paths | none (`ANTHROPIC_API_KEY` cleared by an autouse fixture; Claude stubbed) |
| Frontend components | Vitest + Testing Library (jsdom) | Each component's states from fixtures | none |
| Frontend page integration | Vitest + Testing Library | Hooks + components together: rollback on failure, stale audit, panel reset, caching | `fetch` mocked |
| End-to-end smoke | Playwright | Real backend + production build: causal chain, failure, exhaustion, real audit metrics, Claude states, 320px layout | real backend started with a blank key; Claude responses mocked in the browser |

The Playwright mobile project runs at **320 CSS px**, the width WCAG 2.1 SC 1.4.10 (Reflow) requires content to work at. At 390px the old button overflow was hidden by the smaller padding, so the test would not have caught a regression there.

### 2.12 Feed audit: two distributions, one interpretable spread measure (M1.3)

The old audit computed one distribution over **liked** tags only and called it "feed diversity". That answers "what did you like?", not "what did the feed show you?", and those differ exactly when the feedback loop is interesting (a skipped post was still served). M1.3 reports both:

- **exposure**: every post the user responded to (what the recommender showed);
- **liked**: posts with a positive action. "Positive" is derived from `signals.ACTION_WEIGHTS` (weight > 0), so a future positive signal joins automatically and the audit cannot disagree with the recommender about what counts as approval.

Each post contributes a total weight of 1, split across its tags. Previously a four-tag post counted four times as much as a one-tag post.

Spread is the **effective number of topics**, `exp(H)` where `H` is the Shannon entropy in nats: 1 for a single topic, *k* for an even mix of *k* topics. Unlike normalized entropy (0–100), it has a unit people can picture and does not depend on how many topics happen to be present. The old **concentration score** was `100 − diversity`, the same number in reverse, so it was dropped rather than presented as independent evidence. The dominant topic and its share are kept because they answer a different question (what leads, not how spread out).

### 2.13 Narrowing is decided by a null model, not by Claude or a fixed threshold (M1.3)

Previously Claude chose `narrowing_level`, which broke the rule that every quantitative claim comes from application state. A fixed threshold on raw variety would not work either: five posts can only touch a handful of topics, so almost every short session would look "narrow".

Instead, `narrowing_assessment` compares the user's exposure with **2,000 random, non-personalized feeds of the same length** drawn without replacement from the same catalog (`random.Random(0)`, so results are reproducible). It reports `more_varied_random_pct`, the share of random feeds that were more varied than the user's (ties count as half, so a feed indistinguishable from random scores about 50). The levels are **high ≥ 90** and **moderate ≥ 70**.

- Because the cut-offs are percentiles of the null distribution, their false-positive rate is known: about 10% of random feeds are labeled high and about 30% at least moderate. `test_thresholds_have_the_documented_false_positive_rate` measures this on independent random feeds (observed 8.4–11.3% and 28.4–32.6% per length).
- Liking every served post is labeled high at 5, 8 and 12 posts (95.8, 98.4 and 99.9); skipping everything is low. Both are tests.
- This is a descriptive comparison, not a significance test. The thresholds are design choices and are listed as such in `limitations`, which the API returns and the UI shows.
- The baseline depends only on catalog content and length, so it is `lru_cache`d on an order-independent catalog signature (13–28 ms measured the first time per length, then ~0).

### 2.14 Sample-size and end-of-catalog guards (M1.3)

- Effective topics are withheld (`null`, with `sufficient_data: false`) below **5 exposures** or **3 likes**. The raw distribution is still shown; only the summary statistic is withheld. With one like, the old metric reported 100% diversity.
- Narrowing is not measured below 5 exposures, or once **more than 75% of the catalog** has been seen. Posts never repeat, so near the end every feed contains nearly the same posts (at 15 of 16 there are only 16 possible feeds) and the percentile stops meaning anything; a random shuffle was labeled "moderate" there before this guard.
- Every withheld value carries a human-readable `reason`, so the UI and Claude explain the absence instead of guessing.

### 2.15 Claude is optional and singular (M1.3)

- `/explain` (raw `anthropic` SDK, a model retired on 2026-11-30, not used by the UI) was removed. `llm.py` is the only Claude client. `anthropic` stays pinned in `requirements.txt` as `langchain-anthropic`'s compatibility constraint.
- `interpret_feed` never raises. It returns `ai_status`: `ok`, `not_configured` (no or blank `ANTHROPIC_API_KEY`; Claude is not called), or `failed` (any exception; logged server-side with its traceback, and the client gets a fixed message, so internal details never leak). `/audit` returns 200 with full metrics in all three cases. The frontend shows a status notice in place of the interpretation and still renders every metric. Transport failures (non-2xx) are still shown as errors.
- The model is `CLAUDE_MODEL` (default `claude-sonnet-5`, the model this project already used), built lazily and cached per model ID, with a 30 s timeout, 2 retries, and 1,024 output tokens.
- Claude receives exactly the metrics the client receives (a test asserts equality), plus the last 10 interactions. The prompt tells it that the narrowing level and any withheld values are final, to keep exposure and likes distinct, not to compute numbers, and that this is a simulation that knows nothing about the user's real interests or any real platform. `FeedAudit` no longer has a `narrowing_level` field, so Claude cannot return one.


### 2.16 Continuous integration (M1.4)

`.github/workflows/ci.yml` runs the same commands the README documents, so a check that passes locally means the same thing in CI.

- **Three jobs.** `backend` (pytest, Python 3.10 and 3.14) and `frontend` (`typecheck`, `lint`, `test`, `build` on Node 24) run in parallel. `e2e` waits for both (`needs`): it's the slowest and most expensive job (browser install, production build, two servers), and when a unit check fails, an E2E failure would only repeat the same signal.
- **Python matrix.** No version was pinned. The matrix tests the two ends of the range the pinned dependencies support with prebuilt wheels: 3.10 (the development version) and 3.14. The newest stable, 3.15, is excluded on evidence: `jiter==0.16.0` (pulled in by the `anthropic` pin) publishes wheels only up to CPython 3.14, so pip would have to compile it from Rust source. Newer jiter releases add 3.15 but drop 3.10, so moving to 3.15 is a dependency-upgrade decision, not a CI setting. E2E runs on 3.14 only, because the runtime path doesn't change between versions.
- **Least privilege.** `permissions: contents: read`, `persist-credentials: false`, and no secrets. Pull requests from forks get no secrets anyway, so a suite that needed an API key would fail there. D18 and the blank key in `playwright.config.ts` make that unnecessary.
- **Reproducibility.** `npm ci` installs exactly the lockfile. pip installs from pinned `requirements*.txt`. Caches are keyed on those files. Actions are GitHub's own and pinned to major versions (`@v7`). Pinning to commit SHAs would be stricter, but it needs an update bot to stay current; that is deferred.
- **Signal quality.** `forbidOnly` fails the run if a `test.only` is committed. Playwright retries once in CI, but a test that passes only on retry is still reported as "flaky", not hidden. On failure the Playwright traces are uploaded (7-day retention), so a CI-only failure can be replayed locally.
- **Cost control.** `concurrency` cancels a run when a newer push arrives on the same branch or PR. Every job has a timeout (10, 10, and 15 minutes).

### 2.17 Real videos through TikTok's official player (M2.1)

Research, observed player behavior, terms notes and the curation guide are in [`tiktok-embed.md`](tiktok-embed.md).

- **Content is data, validated at startup.** Video posts are curated in `backend/content/tiktok_videos.json` and validated by Pydantic models (`VideoPost`, `TikTokMedia`) with `extra="forbid"`. The checks: numeric-string IDs, a canonical `source_url` that matches the creator and ID, lowercase unique tags, no post-ID collisions with the mock posts, and no repeated videos. A bad entry stops the app with the file and entry index, instead of failing later in the browser. A video post has the same fields as a mock post plus `media`, so the recommender, traces and audit work on videos unchanged. Scoring ignores `media` (tested).
- **Video IDs are strings end to end.** TikTok IDs (~7×10¹⁸) exceed `Number.MAX_SAFE_INTEGER` (~9×10¹⁵). Parsed as numbers in the browser they would silently change, and the wrong video would play. The validator rejects numeric IDs.
- **The mock posts stay** (spec: "preserve existing mock content as a fallback"). They are unchanged and remain in the catalog next to the videos. Whether they leave the served catalog once ~40 videos exist is a later decision.
- **Tests don't depend on curated content.** An autouse fixture runs the API tests on `MOCK_POSTS` (the catalog the golden sequences were recorded on), and E2E starts the backend with `VIDEO_CATALOG_PATH` pointing at an empty file. Adding videos therefore can't break algorithm tests (shown by running the suite against an 18-post catalog: all pass; without the fixture, 66 fail). Video behavior has its own tests with fixture catalogs, and `test_shipped_video_file_is_valid…` validates the real file.
- **"Loaded" and "broken" come from different signals.** The player sends `onPlayerReady` only after the viewer's first interaction (observed, §2 of the notes). So the component shows "Loading video..." until the iframe's `load` event and treats only an explicit `onPlayerError` (except 3002, autoplay blocked) as failure. There is no timeout, because one would mark working videos as broken.
- **Strict message filter** (`lib/tiktok.ts`): the origin must be `https://www.tiktok.com`, `event.source` must be this player's iframe window (several players can't confuse each other), and the payload must be the documented `{"x-tiktok-player": true, type}` object. This rejects the player's own analytics strings and any message from another frame.
- **Failure never blocks the feed.** On error, the player is replaced by an explanation and an "Open on TikTok" link, while the title, topics and actions stay. The user can still respond, and the session continues.
- **Clarity about which algorithm is acting.** `rel=0` makes the player's end screen suggest the creator's own videos instead of TikTok-recommended ones. A notice under each video says Algorithm Mirror chose it with its own rules, not TikTok's algorithm. The same notice discloses that TikTok's player may collect data (Developer Terms III.2(c)) and links TikTok's Privacy Policy.
- **No playback telemetry yet.** The player can report state and current time; recording them is Phase 3, after a review against the terms' profiling restriction.
- **E2E uses a stub player at TikTok's real URL** (`page.route`). The browser enforces the real origin and frame boundaries, so the filter is tested as in production while CI never contacts TikTok. The real player was checked manually: a working video, an invalid ID (real `onPlayerError` → fallback), and 1280px / 320px layouts with no overflow.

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
| 3.4 | Feed Audit measures liked-tag diversity only (labeled "feed diversity"); 1 like = 100% diverse; no-evidence sessions score 100 concentration; concentration = 100 − diversity; `narrowing_level` chosen by the LLM | ✅ Resolved (M1.3, §2.12–2.14): separate exposure and liked distributions; effective topics withheld for small samples; concentration dropped; narrowing decided by a seeded null model |
| 3.5a | Backend could not start from `requirements.txt` (`langchain-anthropic` missing) | ✅ Resolved: pinned `langchain-anthropic==1.5.1`, which resolves against the existing `anthropic==0.116.0` pin |
| 3.5b | Two Claude stacks; `/explain` uses a model retired 2026-11-30; `llm.py` uses previous-generation `claude-sonnet-5` | ✅ Resolved (M1.3, §2.15): `/explain` removed; one client; model set by `CLAUDE_MODEL`. The default stays `claude-sonnet-5` (the current Sonnet is `claude-sonnet-5-6`; switching is an owner decision) |
| 3.5c | `/audit` returns 502 and drops deterministic metrics when the LLM fails | ✅ Resolved (M1.3, §2.15) |
| 3.6a | `page.tsx` monolith, no components or frontend tests | ✅ Resolved (M1.2): 50-line page + hooks + components; 40 Vitest tests; 6 Playwright tests |
| 3.6b | 4 ESLint errors | ✅ Resolved (0 errors) |
| 3.6c | Hard-coded API URL and CORS origin | ✅ Resolved (M1.2): `NEXT_PUBLIC_API_URL`, `ALLOWED_ORIGINS` (validated) |
| 3.6d | No `pytest` in requirements, `PYTHONPATH` needed | ✅ Resolved: `requirements-dev.txt`, `pytest.ini` |
| 3.6e | Stale remote branches | ⏳ Open (needs owner approval) |
| new | Audit request can still arrive after a newer action (stale response) | ✅ Resolved (M1.2, §2.9) |
| new | Like/Skip/Not interested buttons overflow the card at narrow widths (pre-existing) | ✅ Resolved (M1.2): wrapping + responsive padding; Playwright check at 320px |
| new | Next.js inferred the wrong workspace root from a lockfile outside the repo | ✅ Resolved (M1.2): `turbopack.root` pinned in `next.config.ts` |

---

## 4. Target architecture

The target is a **modular monolith** (per spec). Modules are introduced only when a milestone needs them.

```
backend/
  catalog.py      ✅ content library: mock posts + validated video metadata (M2.1); ~40 videos next
  signals.py      ✅ action types + weights; extended with implicit signals and a
                     configurable feedback-weighting function in Phase 3
  recommender.py  ✅ profile → eligibility → scoring → ranking → selection;
                     explicit configurable stages in Phase 4
  rec_trace.py    ✅ explanation builders consuming recommender output
  audit.py        ✅ deterministic analytics; Phase 5 adds repetition, coverage, trends
  llm.py          ✅ Claude interpretation layer only; optional, never raises
  main.py         ✅ thin routes + schemas + validation
frontend/
  app/page.tsx    ✅ layout only
  hooks/          ✅ useFeedSession, useFeedAudit
  components/     ✅ Feed, TikTokPlayer (M2.1), UserModel, RecommendationTrace,
                     InteractionImpact, CandidateRanking, FeedAudit, DeepDive; later phases add
                     BehavioralSignals, AlgorithmControls, CounterfactualComparison, LiteracyAssessment
  lib/            ✅ api.ts (typed client, NEXT_PUBLIC_API_URL), types.ts, format.ts
```

### Decision log

| # | Decision | Status | Rationale |
|---|---|---|---|
| D1 | One scoring implementation shared by `/recommend`, trace, impact, and audit weights | ✅ M1.1 | Explanations must describe the code that served the recommendation |
| D2 | Total order `(-score, post_id)` on unrounded scores; round only for display | ✅ M1.1 | Catalog-order independent; safe under continuous weights |
| D3 | `/recommend` returns its own trace snapshot; the UI renders it instead of recomputing | ✅ M1.1 | Spec "original state snapshot" without persistence (see §2.2 for the deviation) |
| D4 | Stay stateless until a milestone needs server state; then SQLite with `scoring_version`, config, and candidate scores | Deferred | Pure functions keep counterfactuals and tests simple |
| D5 | Validate actions (`Literal`), post existence, and uniqueness at the API edge; strict `action_weight` in the core | ✅ M1.1 | Malformed histories previously corrupted state silently |
| D6 | Deterministic audit metrics always returned; LLM section may be `null` with a reason | ✅ M1.3 | Graceful degradation (§2.15) |
| D7 | One Claude client with a configurable model ID; remove dead `/explain` | ✅ M1.3 | Removes the retired model; one place to change models |
| D8 | Heuristic scores labeled "score", never "probability", until learned models exist | Standing | The UI now states "heuristic affinity score, not a probability" |
| D9 | Golden-sequence regression fixture guards served behavior across refactors | ✅ M1.1 | Refactors must be provably behavior-preserving |
| D10 | Components are presentational; hooks own state; `lib/api.ts` owns HTTP | ✅ M1.2 | Testable states without network; one place per concern |
| D11 | Audit results keyed by history length and filtered at render time; panel state keyed by served snapshot | ✅ M1.2 | Stale results impossible by construction rather than by cleanup (§2.9) |
| D12 | Hand-written TS contract types instead of OpenAPI codegen | ✅ M1.2 (revisit) | Small API; avoids a codegen step for now |
| D13 | CORS origins from `ALLOWED_ORIGINS`, validated, wildcard rejected | ✅ M1.2 | Deployable without code changes; fails fast on misconfiguration |
| D14 | E2E suite never calls Claude | ✅ M1.2, revised M1.3 | M1.3: the backend runs with a blank key, so `/audit` metrics are tested end to end for real; only Claude's replies are mocked. Trade-off unchanged: no automated test exercises the real Claude call; that path needs manual verification with an API key |
| D15 | Narrowing is a percentile against a seeded null model, not a fixed diversity threshold | ✅ M1.3 | Raw variety depends on sample size; the null model makes the label length-aware with a known false-positive rate (§2.13) |
| D16 | Spread = effective number of topics; concentration score dropped | ✅ M1.3 | Interpretable unit; concentration was 100 − diversity, not a second measurement (§2.12) |
| D17 | Summary statistics withheld below 5 exposures / 3 likes; narrowing not measured above 75% of catalog | ✅ M1.3 | Small or exhausted samples produce numbers that look meaningful but aren't (§2.14) |
| D18 | Tests clear `ANTHROPIC_API_KEY` by default | ✅ M1.3 | `llm.py` loads `backend/.env`; without this, a developer's key would make tests call and bill Claude |
| D19 | GitHub Actions CI with three jobs: backend matrix, frontend checks, then E2E; read-only token, no secrets | ✅ M1.4 (passing on GitHub Actions) | Every documented check runs on every PR; the hermetic tests mean CI needs no API key (§2.16) |
| D20 | Embed Player only (not oEmbed); metadata curated by hand in validated JSON; nothing downloaded | ✅ M2.1 | oEmbed is being deprecated; the terms prohibit scraping; the spec forbids rehosting (§2.17) |
| D21 | TikTok video IDs are strings everywhere | ✅ M2.1 | They exceed JavaScript's exact integer range |
| D22 | Algorithm tests pinned to `MOCK_POSTS`; E2E runs with an empty video catalog | ✅ M2.1 | Curated content must not change algorithm tests or make CI depend on TikTok |
| D23 | Player "loaded" = iframe `load`; "broken" = `onPlayerError` only; no ready timeout | ✅ M2.1 | `onPlayerReady` arrives only after user interaction (observed) |
