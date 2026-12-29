import type { AuditResponse } from "@/lib/types";

type FeedAuditProps = {
  audit: AuditResponse;
};

/**
 * Deterministic metrics (computed by the backend) followed by Claude's
 * interpretation of them. Metric definitions are revisited in M1.3.
 */
export function FeedAudit({ audit }: FeedAuditProps) {
  const { metrics, ai_analysis: analysis } = audit;

  return (
    <div className="space-y-6 mt-6">
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">Feed diversity</p>
          <p className="text-4xl font-semibold mt-1">{metrics.diversity_score}</p>
          <div className="h-2 bg-neutral-800 rounded mt-2" aria-hidden="true">
            <div
              className="h-2 bg-white rounded"
              style={{ width: `${metrics.diversity_score}%` }}
            />
          </div>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">
            Feed concentration
          </p>
          <p className="text-4xl font-semibold mt-1">{metrics.concentration_score}</p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">Dominant topic</p>
          <p className="text-xl mt-1">{metrics.dominant_topic ?? "None yet"}</p>
        </div>
      </div>

      <div>
        <h3 className="font-semibold">What the algorithm sees</h3>
        <ul className="mt-3 space-y-2">
          {metrics.top_topics.map((topic) => (
            <li key={topic.topic} className="flex justify-between text-sm">
              <span>{topic.topic}</span>
              <span className="text-neutral-400">{topic.share}%</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="border-t border-neutral-800 pt-5">
        <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
          Claude interpretation
        </p>
        <p className="leading-relaxed text-neutral-200">{analysis.summary}</p>
      </div>

      <div>
        <p className="text-sm font-medium mb-2">Patterns detected</p>
        <ul className="space-y-2 text-sm text-neutral-300">
          {analysis.dominant_patterns.map((pattern) => (
            <li key={pattern}>• {pattern}</li>
          ))}
        </ul>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500">Feed narrowing</p>
          <p className="text-lg capitalize mt-1">{analysis.narrowing_level}</p>
        </div>

        <div>
          <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
            Change your feed
          </p>
          <p className="text-sm text-neutral-300">{analysis.suggested_action}</p>
        </div>
      </div>

      <div className="bg-neutral-950 p-4 rounded-xl">
        <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">Mirror</p>
        <p className="italic text-neutral-200">{analysis.user_reflection}</p>
      </div>
    </div>
  );
}
