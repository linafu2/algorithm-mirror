# Algorithm Mirror

[![CI](https://github.com/linafu2/algorithm-mirror/actions/workflows/ci.yml/badge.svg)](https://github.com/linafu2/algorithm-mirror/actions/workflows/ci.yml)

A transparent mock social feed for learning how recommendation systems work. Like, skip, or mark posts as not interested, then see exactly how those choices build a profile and shape what you see next.

This is currently a **simplified simulation** for algorithmic literacy, not a replica of any real platform's algorithm.

## What you can do

### Feed

- Browse the feed at [http://localhost:3000](http://localhost:3000): 16 mock text posts, plus any curated TikTok videos, which play in TikTok's official embedded player (see [Content](#content))
- **Like**, **Skip**, or **Not interested** on each post
- Get the next recommendation from a deterministic tag-scoring engine

### Sidebar (always visible)

- **Visible user model** — live tag weights inferred from your session
- **Why this recommendation?** — plain-English summary plus per-tag match scores for the current post

### Deep dive

Two analysis modes below the feed:

**Trace this recommendation**

Deterministic, fully explainable scoring — no LLM involved. The trace is a
**serve-time snapshot**: `/recommend` computes it in the same pass that picks
the post, and the UI shows that snapshot, so the explanation always describes
the post actually on screen (including the very first, cold-start post).

- Tag-level score breakdown for the served post
- Last interaction impact: profile change → score and rank changes for the remaining posts
- The full ranking at the moment the post was served (the served post is #1)

**Audit my algorithm** (`POST /audit`)

Session-level reflection: deterministic metrics, optionally interpreted by Claude.

- **What the algorithm showed you** vs **what you liked**: two separate topic
  distributions (each post counts once, split across its tags)
- Variety as *effective number of topics* (exp of Shannon entropy), withheld
  below 5 shown / 3 liked posts
- **Feed narrowing** (low / moderate / high), decided by comparing your feed with
  2,000 seeded random feeds of the same length; not measured below 5 posts or
  once more than 75% of the catalog has been seen
- Claude's summary, patterns, a reflection question, and a suggested action

Metrics never depend on Claude. Without an API key, or if Claude fails, `/audit`
still returns 200 with the metrics and `ai_status` `"not_configured"` / `"failed"`.

## How the algorithm works

Each post has tags. Every action updates your visible profile:

| Action           | Effect per tag |
|------------------|----------------|
| Like             | +2             |
| Skip             | −0.5           |
| Not interested   | −2             |

The next post is the **unseen post with the highest total tag score**; ties are broken by the lowest post ID, so the ranking never depends on catalog order. Scores are heuristic affinities, not probabilities. The weights are experimental design choices for this simulation, not any platform's real weights, and are defined once in `backend/signals.py`.

Posts live in `backend/catalog.py` as the `POSTS` list. Edit titles, tags, tone, and intensity there to change the mock catalog.

## Project structure

```
algorithm-mirror/
├── backend/
│   ├── main.py          # FastAPI routes, request validation
│   ├── config.py        # Environment settings (ALLOWED_ORIGINS, CLAUDE_MODEL)
│   ├── catalog.py       # Content library: mock posts + validated video loader
│   ├── content/         # tiktok_videos.json: curated video metadata
│   ├── signals.py       # Action types + feedback weights (single source of truth)
│   ├── recommender.py   # Profile building, scoring, ranking (the only scoring code)
│   ├── rec_trace.py     # Trace snapshot, reason text, interaction impact
│   ├── audit.py         # Feed-audit metrics + narrowing null model (deterministic)
│   ├── llm.py           # Claude interpretation of the metrics (optional)
│   └── tests/           # Unit, API integration, golden regression fixtures
├── frontend/
│   ├── app/page.tsx     # Page layout: wires hooks to components
│   ├── hooks/           # useFeedSession (recommendations), useFeedAudit (audit)
│   ├── components/      # Feed, UserModel, RecommendationTrace, InteractionImpact,
│   │                    # CandidateRanking, FeedAudit, DeepDive, TikTokPlayer, ...
│   ├── lib/             # api.ts (typed client), types.ts (API contracts), format.ts,
│   │                    # tiktok.ts (embed player URL + message filter)
│   ├── test/            # Shared test fixtures
│   └── e2e/             # Playwright full-stack smoke test
└── README.md
```

## Content

The feed combines two sources:

- **16 mock text posts** (`backend/catalog.py`), kept as fallback content and as the fixed catalog the algorithm tests run on.
- **Curated TikTok videos** (`backend/content/tiktok_videos.json`). Only metadata is stored: the video ID, a canonical URL, the creator's username, and a curator-written title, topic tags, tone and intensity. Videos play in [TikTok's official Embed Player](https://developers.tiktok.com/doc/embed-player) and are never downloaded or rehosted. An unavailable video is replaced by an explanation and a link, and the feed keeps working.

The file is validated at startup. To add videos, follow the curation guide in [`docs/tiktok-embed.md`](docs/tiktok-embed.md#4-curation-guide-adding-a-video), which also records what TikTok's documentation and terms say.

Algorithm Mirror chooses videos with its own transparent rules. It does not use or imitate TikTok's recommendation algorithm.

## Run locally

Requires Python 3.10–3.14 (CI tests both ends) and Node.js 24. Python 3.15 needs newer dependency pins (`jiter==0.16.0` has no 3.15 wheels).

Use two terminals — backend first, then frontend.

### Backend (port 8000)

First-time setup:

```bash
cd backend
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env   # optional: needed for AI feed audit
uvicorn main:app --reload
```

If port 8000 is already in use:

```bash
kill $(lsof -ti :8000)
```

### Frontend (port 3000)

First-time setup:

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). The frontend calls the API at `http://localhost:8000` by default.

## API endpoints

| Method | Path         | Purpose                                      |
|--------|--------------|----------------------------------------------|
| GET    | `/posts`     | Return all mock posts                        |
| POST   | `/recommend` | Next post, profile, reason, and its trace snapshot |
| POST   | `/trace`     | Recompute the trace for a history (same function as `/recommend`; not used by the UI) |
| POST   | `/audit`     | Feed metrics + optional Claude interpretation (`ai_status`: `ok` / `not_configured` / `failed`) |

## Environment

Create `backend/.env`:

```
ANTHROPIC_API_KEY=your_key_here
```

- **Feed, profile, trace** — work without a key
- **Feed audit metrics** — work without a key
- **Feed audit interpretation** — requires a key (`langchain-anthropic` is installed by `requirements.txt`)

Optional settings (see `backend/.env.example` and `frontend/.env.example`):

| Variable | Where | Default | Purpose |
|----------|-------|---------|---------|
| `ALLOWED_ORIGINS` | `backend/.env` | `http://localhost:3000` | Comma-separated browser origins allowed by CORS. `*` is rejected. |
| `CLAUDE_MODEL` | `backend/.env` | `claude-sonnet-5` | Model for the audit interpretation. |
| `VIDEO_CATALOG_PATH` | `backend/.env` | `content/tiktok_videos.json` | Curated video file (relative to `backend/`). The end-to-end tests point it at an empty file. |
| `NEXT_PUBLIC_API_URL` | `frontend/.env.local` | `http://localhost:8000` | Backend URL. Inlined at build time: rebuild or restart `npm run dev` after changing it. |

Interaction histories are validated: unknown actions, unknown post IDs, and
duplicate posts are rejected with HTTP 422.

## Tests

Backend (unit + API integration):

```bash
cd backend
source venv/bin/activate
pip install -r requirements-dev.txt   # first time: adds pytest
pytest -v
```

Frontend (type check, lint, component + page integration with the network mocked, production build):

```bash
cd frontend
npm run typecheck
npm run lint
npm test
npm run build
```

End-to-end smoke test (real backend + production frontend build). The backend
is started with `ANTHROPIC_API_KEY` blanked, so Claude is never called; Claude's
responses are mocked in the browser where a test needs them. Playwright starts
both servers (an already-running local backend is reused as is):

```bash
cd frontend
npx playwright install chromium        # first time only
npm run test:e2e
# Options: BACKEND_PYTHON=/path/to/python (default ../backend/venv/bin/python)
#          PLAYWRIGHT_CHANNEL=chrome     (use an installed Chrome)
```

### Continuous integration

[`.github/workflows/ci.yml`](.github/workflows/ci.yml) runs the commands above
on every pull request and every push to `main`:

| Job | Runs | Notes |
|-----|------|-------|
| Backend tests | `pytest` on Python 3.10 and 3.14 | clean install from `requirements-dev.txt` |
| Frontend checks | `typecheck`, `lint`, `test`, `build` on Node 24 | `npm ci` from the lockfile |
| End-to-end tests | Playwright on the real stack | runs only if both jobs above pass; traces uploaded on failure |

CI needs no secrets: no test calls Claude. A newer push to the same branch
cancels the older run.

`tests/fixtures/golden_sequences.json` records the posts served by the
pre-refactor recommender for 63 sessions; `test_api.py` replays them to prove
refactors do not change what users see. Regenerate it only for an intentional
ranking change (and bump `SCORING_VERSION` in `recommender.py`).

## Stack

- **Backend:** Python, FastAPI, LangChain + `langchain-anthropic` (audit interpretation)
- **Frontend:** Next.js, React, Tailwind CSS, Vitest + Testing Library, Playwright
