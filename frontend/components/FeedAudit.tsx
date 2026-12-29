import type {
  AuditResponse,
  FeedAuditAnalysis,
  Narrowing,
  NarrowingLevel,
  PostSetSummary,
} from "@/lib/types";

type FeedAuditProps = {
  audit: AuditResponse;
};

const TOPICS_SHOWN = 5;

const LEVEL_MEANING: Record<NarrowingLevel, string> = {
  high: "Much less varied than a random feed.",
  moderate: "Somewhat less varied than a random feed.",
  low: "Within the normal range for a random feed.",
};

const LEVEL_COLOR: Record<NarrowingLevel, string> = {
  high: "text-amber-300",
  moderate: "text-amber-100",
  low: "text-neutral-100",
};

/**
 * Deterministic metrics (computed by backend/audit.py) first, then Claude's
 * interpretation of them, which is optional: the numbers never depend on it.
 */
export function FeedAudit({ audit }: FeedAuditProps) {
  const { metrics } = audit;

  return (
    <div className="space-y-8 mt-6">
      <NarrowingSummary narrowing={metrics.narrowing} exposure={metrics.exposure} />

      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <TopicSummary
          heading="What the algorithm showed you"
          description={`${plural(metrics.exposure.post_count, "post")} you responded to.`}
          summary={metrics.exposure}
          noun="post"
          catalogTopicCount={metrics.catalog_topic_count}
        />
        <TopicSummary
          heading="What you liked"
          description={`${plural(metrics.liked.post_count, "post")} you liked.`}
          summary={metrics.liked}
          noun="liked post"
          catalogTopicCount={metrics.catalog_topic_count}
        />
      </div>

      {audit.ai_status === "ok" && audit.ai_analysis ? (
        <Interpretation analysis={audit.ai_analysis} />
      ) : (
        <div role="status" className="border-t border-neutral-800 pt-5 text-sm text-neutral-400">
          <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
            Claude interpretation unavailable
          </p>
          <p>{audit.ai_message ?? "Claude did not return an interpretation."}</p>
          <p className="mt-1">The numbers above were computed without Claude and are complete.</p>
        </div>
      )}

      <details className="text-sm text-neutral-400 border-t border-neutral-800 pt-5">
        <summary className="cursor-pointer text-neutral-300">
          How these numbers are computed
        </summary>
        <div className="mt-3 space-y-3">
          <p>
            Each post counts once; its weight is split evenly across its tags.
            &quot;Evenly mixed topics&quot; is the exponential of the Shannon
            entropy of that distribution.
          </p>
          <p>
            Narrowing compares your feed with{" "}
            {metrics.narrowing.baseline_samples.toLocaleString("en-US")} random,
            non-personalized feeds of the same length from the same catalog
            (fixed seed {metrics.narrowing.baseline_seed}; equally varied feeds count
            as half). High means at least {metrics.narrowing.thresholds.high}% of them
            were more varied; moderate, at least {metrics.narrowing.thresholds.moderate}%.
          </p>
          <ul className="list-disc pl-5 space-y-1">
            {metrics.limitations.map((limitation) => (
              <li key={limitation}>{limitation}</li>
            ))}
          </ul>
        </div>
      </details>
    </div>
  );
}

function NarrowingSummary({
  narrowing,
  exposure,
}: {
  narrowing: Narrowing;
  exposure: PostSetSummary;
}) {
  return (
    <section aria-label="Feed narrowing">
      <p className="text-xs uppercase tracking-wider text-neutral-500">Feed narrowing</p>

      {narrowing.level === null ? (
        <>
          <p className="text-xl mt-1">Not measured yet</p>
          <p className="text-sm text-neutral-400 mt-1">{narrowing.reason}</p>
        </>
      ) : (
        <>
          <p className={`text-3xl font-semibold capitalize mt-1 ${LEVEL_COLOR[narrowing.level]}`}>
            {narrowing.level}
          </p>
          <p className="text-sm text-neutral-300 mt-1">{LEVEL_MEANING[narrowing.level]}</p>
          <p className="text-sm text-neutral-400 mt-3 max-w-prose">
            {narrowing.more_varied_random_pct}% of random feeds with the same{" "}
            {plural(exposure.post_count, "post")} covered a wider mix of topics than yours.
            Yours is as varied as {exposure.effective_topics} evenly mixed topics; a typical
            random feed, {narrowing.random_median_effective_topics}.
          </p>
        </>
      )}
    </section>
  );
}

function TopicSummary({
  heading,
  description,
  summary,
  noun,
  catalogTopicCount,
}: {
  heading: string;
  description: string;
  summary: PostSetSummary;
  noun: string;
  catalogTopicCount: number;
}) {
  const shown = summary.topics.slice(0, TOPICS_SHOWN);
  const hidden = summary.topics.length - shown.length;

  return (
    <section aria-label={heading}>
      <h3 className="font-semibold">{heading}</h3>
      <p className="text-sm text-neutral-500">{description}</p>

      {summary.post_count === 0 ? (
        <p className="text-sm text-neutral-400 mt-3">Nothing yet.</p>
      ) : (
        <>
          <p className="text-sm text-neutral-300 mt-3">
            {summary.effective_topics !== null
              ? `As varied as ${summary.effective_topics} evenly mixed topics (the catalog has ${catalogTopicCount}).`
              : `Variety is shown after ${plural(summary.min_posts, noun)}; ${summary.post_count} so far.`}
          </p>
          <ul className="mt-3 space-y-2">
            {shown.map((topic) => (
              <li key={topic.topic} className="text-sm">
                <div className="flex justify-between gap-3">
                  <span className="min-w-0 truncate">{topic.topic}</span>
                  <span className="text-neutral-400 shrink-0">{topic.share}%</span>
                </div>
                <div className="h-1.5 bg-neutral-800 rounded mt-1" aria-hidden="true">
                  <div className="h-1.5 bg-white rounded" style={{ width: `${topic.share}%` }} />
                </div>
              </li>
            ))}
          </ul>
          {hidden > 0 && (
            <p className="text-xs text-neutral-500 mt-2">and {plural(hidden, "more topic")}</p>
          )}
        </>
      )}
    </section>
  );
}

function Interpretation({ analysis }: { analysis: FeedAuditAnalysis }) {
  return (
    <section aria-label="Claude interpretation" className="border-t border-neutral-800 pt-5 space-y-5">
      <div>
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

      <div>
        <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">Change your feed</p>
        <p className="text-sm text-neutral-300">{analysis.suggested_action}</p>
      </div>

      <div className="bg-neutral-950 p-4 rounded-xl">
        <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">Mirror</p>
        <p className="italic text-neutral-200">{analysis.user_reflection}</p>
      </div>
    </section>
  );
}

function plural(count: number, noun: string): string {
  return `${count} ${noun}${count === 1 ? "" : "s"}`;
}
