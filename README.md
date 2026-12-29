# Algorithm Mirror

A transparent mock social feed for learning how recommendation systems work. Like, skip, or mark posts as not interested, then see exactly how those choices build a profile and shape what you see next.

This is currently a **simplified simulation** for algorithmic literacy, not a replica of any real platform's algorithm.

## What you can do

### Feed

- Browse 16 mock posts at [http://localhost:3000](http://localhost:3000)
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

Session-level reflection combining deterministic metrics with Claude interpretation.

- Diversity and concentration scores (Shannon entropy over topics you liked)
- Dominant topic and top topic shares
- AI summary of patterns, narrowing level, a reflection question, and a suggested next action

Requires an Anthropic API key. Metrics are always computed locally; the LLM only interprets them.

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
│   ├── config.py        # Environment settings (ALLOWED_ORIGINS)
│   ├── catalog.py       # POSTS content library (mock posts)
│   ├── signals.py       # Action types + feedback weights (single source of truth)
│   ├── recommender.py   # Profile building, scoring, ranking (the only scoring code)
│   ├── rec_trace.py     # Trace snapshot, reason text, interaction impact
│   ├── audit.py         # Diversity metrics (deterministic)
│   ├── llm.py           # Claude structured output for feed audit
│   └── tests/           # Unit, API integration, golden regression fixtures
├── frontend/
│   ├── app/page.tsx     # Page layout: wires hooks to components
│   ├── hooks/           # useFeedSession (recommendations), useFeedAudit (audit)
│   ├── components/      # Feed, UserModel, RecommendationTrace, InteractionImpact,
│   │                    # CandidateRanking, FeedAudit, DeepDive, ...
│   ├── lib/             # api.ts (typed client), types.ts (API contracts), format.ts
│   ├── test/            # Shared test fixtures
│   └── e2e/             # Playwright full-stack smoke test
└── README.md
```

## Run locally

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
| POST   | `/audit`     | Feed metrics + AI analysis                   |
| POST   | `/explain`   | Standalone Claude explanation (not wired in UI)|

## Environment

Create `backend/.env`:

```
ANTHROPIC_API_KEY=your_key_here
```

- **Feed, profile, trace** — work without a key
- **Feed audit (AI section)** — requires a key (`langchain-anthropic` is installed by `requirements.txt`)

Optional settings (see `backend/.env.example` and `frontend/.env.example`):

| Variable | Where | Default | Purpose |
|----------|-------|---------|---------|
| `ALLOWED_ORIGINS` | `backend/.env` | `http://localhost:3000` | Comma-separated browser origins allowed by CORS. `*` is rejected. |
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

Frontend (component + page integration, network mocked):

```bash
cd frontend
npm test
```

End-to-end smoke test (real backend + production frontend build; `/audit` is
mocked in the browser, so no API key is used). Playwright starts both servers:

```bash
cd frontend
npx playwright install chromium        # first time only
npm run test:e2e
# Options: BACKEND_PYTHON=/path/to/python (default ../backend/venv/bin/python)
#          PLAYWRIGHT_CHANNEL=chrome     (use an installed Chrome)
```

`tests/fixtures/golden_sequences.json` records the posts served by the
pre-refactor recommender for 63 sessions; `test_api.py` replays them to prove
refactors do not change what users see. Regenerate it only for an intentional
ranking change (and bump `SCORING_VERSION` in `recommender.py`).

## Stack

- **Backend:** Python, FastAPI, Anthropic SDK, LangChain (audit)
- **Frontend:** Next.js, React, Tailwind CSS, Vitest + Testing Library, Playwright
