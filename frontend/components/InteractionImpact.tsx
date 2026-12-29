import { formatAction, formatSigned, signClass } from "@/lib/format";
import type { InteractionImpact as Impact } from "@/lib/types";

type InteractionImpactProps = {
  impact: Impact;
  maxShifts?: number;
};

/**
 * Causal chain for the latest action: action → profile change → ranking
 * change, compared over the same pool of remaining posts.
 */
export function InteractionImpact({ impact, maxShifts = 5 }: InteractionImpactProps) {
  return (
    <section aria-label="Last interaction impact" className="border border-neutral-800 rounded-2xl p-5">
      <p className="text-xs uppercase tracking-wider text-neutral-500">
        Last interaction only
      </p>

      <h3 className="text-xl font-semibold mt-2">Last interaction impact</h3>

      <p className="text-sm text-neutral-400 mt-1">
        What changed from your most recent action alone, before vs. after that
        single like, skip, or not interested.
      </p>

      <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto_1fr] gap-6 lg:gap-4 items-start">
        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">
            Your last action
          </p>
          <p className="mt-3 text-lg">
            <span className="font-medium">{formatAction(impact.interaction.action)}</span>
            {" · "}
            <span className="text-neutral-300">{impact.interaction.title}</span>
          </p>
        </div>

        <Arrow />

        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">
            Profile change from this action
          </p>
          <ul className="mt-4 space-y-3">
            {impact.profile_changes.map((change) => (
              <li key={change.tag} className="flex items-center justify-between gap-4">
                <span className="text-sm">{change.tag}</span>
                <span className="flex items-center gap-2 font-mono text-sm">
                  <span className="text-neutral-500">{change.before}</span>
                  <span className="text-neutral-600">→</span>
                  <span>{change.after}</span>
                  <span className={signClass(change.delta)}>
                    {formatSigned(change.delta)}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <Arrow />

        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">
            Biggest shifts from this action
          </p>
          <ul className="mt-4 space-y-3">
            {impact.candidate_changes.length === 0 && (
              <li className="text-sm text-neutral-500">
                No unseen posts remain, so there is nothing left to re-rank.
              </li>
            )}
            {impact.candidate_changes.slice(0, maxShifts).map((candidate) => (
              <li key={candidate.post_id} className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm">{candidate.title}</p>
                  <p className="text-xs text-neutral-500 mt-1 font-mono">
                    {candidate.before_score} → {candidate.after_score}
                  </p>
                </div>
                <RankChange change={candidate.rank_change} />
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

function Arrow() {
  return (
    <div
      aria-hidden="true"
      className="hidden lg:flex items-center justify-center text-neutral-600 text-2xl pt-8"
    >
      →
    </div>
  );
}

function RankChange({ change }: { change: number }) {
  if (change > 0) {
    return (
      <span className="text-sm shrink-0 text-green-400" aria-label={`up ${change}`}>
        ↑ {change}
      </span>
    );
  }
  if (change < 0) {
    return (
      <span className="text-sm shrink-0 text-red-400" aria-label={`down ${-change}`}>
        ↓ {-change}
      </span>
    );
  }
  return (
    <span className="text-sm shrink-0 text-neutral-600" aria-label="no change">
      —
    </span>
  );
}
