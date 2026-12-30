import type { AlgorithmReason } from "@/lib/types";

type RecommendationReasonProps = {
  reason: AlgorithmReason | null;
};

export function RecommendationReason({ reason }: RecommendationReasonProps) {
  return (
    <div>
      <h2 className="text-xl font-semibold mb-3">Why this recommendation?</h2>
      {reason ? (
        <div className="space-y-3 text-sm">
          <p className="text-neutral-200 leading-relaxed">{reason.summary}</p>
          <p className="text-xs text-neutral-500">
            Run a trace below for tag-level scoring, your last action&apos;s
            impact, and the full ranking at the moment this post was served.
          </p>
        </div>
      ) : (
        <p className="text-neutral-400 text-sm">No recommendation reason yet.</p>
      )}
    </div>
  );
}
