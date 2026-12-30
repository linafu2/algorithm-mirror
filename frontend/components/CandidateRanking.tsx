import type { TraceCandidate } from "@/lib/types";

type CandidateRankingProps = {
  candidates: TraceCandidate[];
  servedPostId: number;
};

/** The full ranking at the moment a post was served (historical, not a forecast). */
export function CandidateRanking({ candidates, servedPostId }: CandidateRankingProps) {
  const highestScore = candidates[0]?.score || 1;

  return (
    <section
      aria-label="Ranking when this post was served"
      className="border border-neutral-800 rounded-2xl p-5"
    >
      <p className="text-xs uppercase tracking-wider text-neutral-500">
        Serve-time snapshot
      </p>

      <h3 className="text-xl font-semibold mt-2">Ranking when this post was served</h3>

      <p className="text-sm text-neutral-400 mt-1">
        Every post you had not seen yet, ranked by your full profile at that
        moment. The top entry is the post on screen. This is a record of the
        decision, not a forecast: what comes next depends on your next action.
      </p>

      <ol className="mt-4 space-y-2">
        {candidates.map((candidate, index) => {
          // Bars are relative to the top score; non-positive scores show none.
          const width =
            highestScore > 0 ? Math.max(0, (candidate.score / highestScore) * 100) : 0;
          const isServed = candidate.post_id === servedPostId;

          return (
            <li
              key={candidate.post_id}
              data-testid="ranking-row"
              aria-current={isServed ? "true" : undefined}
              className="py-3 border-b border-neutral-900 last:border-b-0"
            >
              <div className="flex justify-between gap-3">
                <div className="flex gap-3 items-center min-w-0">
                  <span className="text-neutral-600">{index + 1}</span>
                  <span className="text-sm">{candidate.title}</span>
                  {isServed && (
                    <span className="shrink-0 text-xs px-2 py-0.5 rounded-full bg-white text-black">
                      served
                    </span>
                  )}
                </div>

                <span className="shrink-0 text-sm font-mono text-neutral-400">
                  {candidate.score}
                </span>
              </div>

              <div className="h-1 bg-neutral-900 rounded mt-2" aria-hidden="true">
                <div
                  className={`h-1 rounded ${isServed ? "bg-white" : "bg-neutral-500"}`}
                  style={{ width: `${width}%` }}
                />
              </div>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
