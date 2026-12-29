import { formatSigned, signClass } from "@/lib/format";
import type { RecommendationTrace as Trace, TraceCandidate } from "@/lib/types";

import { CandidateRanking } from "./CandidateRanking";
import { InteractionImpact } from "./InteractionImpact";

type RecommendationTraceProps = {
  trace: Trace;
};

/** Renders the serve-time snapshot that arrived with the post on screen. */
export function RecommendationTrace({ trace }: RecommendationTraceProps) {
  const { selected, interaction_count: interactionCount } = trace;

  return (
    <div className="space-y-6 mt-6">
      <p className="text-sm text-neutral-400">
        {selected ? (
          <>
            Snapshot recorded when{" "}
            <span className="text-neutral-200">{selected.title}</span> was
            served, computed from your {interactionCount} previous interaction
            {interactionCount === 1 ? "" : "s"}.
          </>
        ) : (
          <>
            Feed complete: no post is being served, so there is no
            recommendation to break down. Below is how your final action changed
            your profile.
          </>
        )}{" "}
        <span className="text-neutral-600">Scoring: {trace.scoring_version}</span>
      </p>

      {selected && (
        <ScoreBreakdown candidate={selected} coldStart={interactionCount === 0} />
      )}

      {trace.impact && <InteractionImpact impact={trace.impact} />}

      {selected && trace.candidates.length > 0 && (
        <CandidateRanking candidates={trace.candidates} servedPostId={selected.post_id} />
      )}
    </div>
  );
}

function ScoreBreakdown({
  candidate,
  coldStart,
}: {
  candidate: TraceCandidate;
  coldStart: boolean;
}) {
  return (
    <section aria-label="Score breakdown" className="border border-neutral-800 rounded-2xl p-5">
      <p className="text-xs uppercase tracking-wider text-neutral-500">
        Current recommendation
      </p>

      <h3 className="text-xl font-semibold mt-2">Score breakdown</h3>

      <p className="text-sm text-neutral-400 mt-1">
        How each tag of this post contributed, using your profile at the moment
        it was served. This is the detail behind the &ldquo;Why this
        recommendation?&rdquo; summary. The total is a heuristic affinity score,
        not a probability.
      </p>

      {coldStart && (
        <p className="text-sm text-neutral-400 mt-3">
          Cold start: you have not interacted with anything yet, so every tag
          contributes 0 and every post ties. Ties are broken by post ID, which
          is why this post came first.
        </p>
      )}

      <ul className="mt-6 space-y-3">
        {candidate.contributions.map(({ tag, contribution }) => (
          <li key={tag} className="flex items-center justify-between">
            <span className="text-sm">{tag}</span>
            <span className={signClass(contribution)}>{formatSigned(contribution)}</span>
          </li>
        ))}
      </ul>

      <div className="border-t border-neutral-800 mt-5 pt-4 flex justify-between">
        <span className="text-sm text-neutral-400">Total ranking score</span>
        <span className="font-semibold">{candidate.score}</span>
      </div>
    </section>
  );
}
