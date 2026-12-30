# Algorithm Mirror — frontend

Next.js (App Router) client for the Algorithm Mirror backend. See the
[root README](../README.md) for setup and the project overview, and
[docs/ARCHITECTURE.md](../docs/ARCHITECTURE.md) for design decisions.

## Layout

| Path | Responsibility |
|------|----------------|
| `app/page.tsx` | Page layout only: connects hooks to components |
| `hooks/useFeedSession.ts` | Interaction history + latest served recommendation and its trace snapshot |
| `hooks/useFeedAudit.ts` | Feed audit for the current history (stale results are never shown) |
| `components/` | Presentational components: typed props in, markup out, no fetching |
| `lib/api.ts` | Typed backend client (`NEXT_PUBLIC_API_URL`) |
| `lib/types.ts` | TypeScript mirror of backend response contracts |
| `test/fixtures.ts` | Backend-shaped payloads for tests |
| `e2e/` | Playwright full-stack smoke test |

## Scripts

```bash
npm run dev        # development server on :3000
npm test           # Vitest: component + page integration tests
npm run test:e2e   # Playwright: full stack (starts backend and frontend)
npm run lint
npm run build
```
