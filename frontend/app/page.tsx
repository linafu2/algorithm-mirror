"use client";

import { useCallback, useEffect, useState } from "react";

const API = "http://localhost:8000";

type Post = {
  id: number;
  title: string;
  tags: string[];
  tone: string;
  intensity: number;
};

type Interaction = {
  post_id: number;
  action: string;
  title: string;
};

type AlgorithmReason = {
  summary: string;
  score: number;
  matched_tags: string[];
  tag_scores: Record<string, number>;
};

type FeedMetrics = {
  diversity_score: number;
  concentration_score: number;
  dominant_topic: string | null;
  top_topics: {
    topic: string;
    share: number;
  }[];
  interaction_count: number;
};

type FeedAudit = {
  summary: string;
  dominant_patterns: string[];
  narrowing_level: "low" | "moderate" | "high";
  user_reflection: string;
  suggested_action: string;
};

type AuditResponse = {
  metrics: FeedMetrics;
  ai_analysis: FeedAudit;
};

type TraceContribution = {
  tag: string;
  contribution: number;
};

type TraceCandidate = {
  post_id: number;
  title: string;
  tags: string[];
  score: number;
  contributions: TraceContribution[];
};

// Serve-time snapshot returned by /recommend alongside the post it explains.
type RecommendationTrace = {
  scoring_version: string;
  interaction_count: number;
  profile: Record<string, number>;
  selected: TraceCandidate | null;
  candidates: TraceCandidate[];
  reason: AlgorithmReason;
  impact: InteractionImpact | null;
};

type RecommendResponse = {
  next_post: Post | null;
  profile: Record<string, number>;
  reason: AlgorithmReason;
  trace: RecommendationTrace;
  catalog_size: number;
};

type ProfileChange = {
  tag: string;
  before: number;
  after: number;
  delta: number;
};

type CandidateChange = {
  post_id: number;
  title: string;
  before_score: number;
  after_score: number;
  score_delta: number;
  before_rank: number | null;
  after_rank: number | null;
  rank_change: number;
};

type InteractionImpact = {
  interaction: {
    post_id: number;
    title: string;
    action: string;
  };
  profile_changes: ProfileChange[];
  candidate_changes: CandidateChange[];
};


// Pure request: no state changes, so a failed call cannot leave the UI
// half-updated.
async function fetchRecommendation(
  nextInteractions: Interaction[]
): Promise<RecommendResponse> {
  const res = await fetch(`${API}/recommend`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(
      nextInteractions.map((i) => ({
        post_id: i.post_id,
        action: i.action,
      }))
    ),
  });

  if (!res.ok) {
    throw new Error("Could not load the next recommendation.");
  }

  return res.json();
}

export default function Home() {
  const [currentPost, setCurrentPost] = useState<Post | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [profile, setProfile] = useState<Record<string, number>>({});
  const [algorithmReason, setAlgorithmReason] = useState<AlgorithmReason | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingAction, setLoadingAction] = useState(false);
  const [error, setError] = useState("");
  const [feedAudit, setFeedAudit] = useState<AuditResponse | null>(null);
  const [auditLoading, setAuditLoading] = useState(false);
  const [auditError, setAuditError] = useState<string | null>(null);
  // Invariant: servedTrace is always the snapshot that explains currentPost.
  // Both are set together from the same /recommend response.
  const [servedTrace, setServedTrace] = useState<RecommendationTrace | null>(null);
  const [traceVisible, setTraceVisible] = useState(false);
  const [traceError, setTraceError] = useState<string | null>(null);
  const [catalogSize, setCatalogSize] = useState<number | null>(null);
  const [analysisTab, setAnalysisTab] = useState<"trace" | "audit">("trace");

  const actionButtonClass =
    "w-full px-4 py-3 rounded-xl bg-white text-black font-medium disabled:opacity-50";

  const showAnalysisPanel = traceVisible || feedAudit !== null;

  function getDeepDiveButtonClass(tab: "trace" | "audit") {
    const hasData = tab === "trace" ? traceVisible : feedAudit !== null;

    if (analysisTab === tab && hasData) {
      return actionButtonClass;
    }

    if (hasData) {
      return "w-full px-4 py-3 rounded-xl bg-neutral-800 text-neutral-200 font-medium hover:bg-neutral-700 disabled:opacity-50";
    }

    return actionButtonClass;
  }

  function showAuditResults() {
    if (!feedAudit) return;
    setAnalysisTab("audit");
    setAuditError(null);
  }

  // Apply one /recommend response atomically: the served post, the sidebar
  // explanation, and the trace snapshot always come from the same response.
  const applyRecommendation = useCallback((data: RecommendResponse) => {
    setCurrentPost(data.next_post);
    setProfile(data.profile);
    setAlgorithmReason(data.reason);
    setServedTrace(data.trace);
    setCatalogSize(data.catalog_size);
  }, []);

  useEffect(() => {
    let cancelled = false;

    fetchRecommendation([])
      .then((data) => {
        if (!cancelled) applyRecommendation(data);
      })
      .catch(() => {
        if (!cancelled) {
          setError("Could not connect to the backend at localhost:8000.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoadingFeed(false);
      });

    return () => {
      cancelled = true;
    };
  }, [applyRecommendation]);

  async function handleAction(action: string) {
    if (!currentPost || loadingAction) return;

    setLoadingAction(true);
    setError("");
    setTraceVisible(false);
    setFeedAudit(null);
    setTraceError(null);
    setAuditError(null);

    const updatedInteractions = [
      ...interactions,
      {
        post_id: currentPost.id,
        action,
        title: currentPost.title,
      },
    ];

    try {
      const data = await fetchRecommendation(updatedInteractions);
      // Commit the interaction only once the backend has accepted it, so a
      // failed request can never record the same post twice on retry.
      setInteractions(updatedInteractions);
      applyRecommendation(data);
    } catch {
      setError("Something went wrong updating your feed. Your last action was not recorded, so please try again.");
    } finally {
      setLoadingAction(false);
    }
  }

  async function runFeedAudit() {
    if (interactions.length === 0) {
      setAuditError(
        "Interact with a few posts before running an audit."
      );
      return;
    }

    if (feedAudit) {
      showAuditResults();
      return;
    }

    setAuditLoading(true);
    setAuditError(null);
  
    try {
      const response = await fetch(`${API}/audit`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ interactions }),
      });
  
      if (!response.ok) {
        throw new Error(
          `Audit failed: ${response.status}`
        );
      }
  
      const data: AuditResponse =
        await response.json();
  
      setFeedAudit(data);
      setAnalysisTab("audit");
    } catch (error) {
      console.error(error);

      setAuditError(
        "Something went wrong while auditing the feed."
      );
      // Errors render only for the active tab; switch so this one is visible
      // even when the trace panel was open.
      setAnalysisTab("audit");
    } finally {
      setAuditLoading(false);
    }
  }

  // No request needed: the trace snapshot arrived with the served post, so it
  // explains exactly what is on screen (including the cold-start post).
  function showRecommendationTrace() {
    if (!servedTrace) {
      setTraceError("No recommendation to explain yet.");
      return;
    }

    setTraceError(null);
    setTraceVisible(true);
    setAnalysisTab("trace");
  }

  return (
    <main className="min-h-screen bg-neutral-950 text-white p-8">
      <div className="max-w-6xl mx-auto space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <section className="md:col-span-2 bg-neutral-900 rounded-2xl p-6">
          <h1 className="text-3xl font-bold mb-2">Algorithm Mirror</h1>
          <p className="text-neutral-400 mb-6">
            A transparent social feed that shows how your actions shape
            recommendations.
          </p>

          {error && (
            <div className="mb-4 rounded-xl border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">
              {error}
            </div>
          )}

          {loadingFeed ? (
            <div className="border border-neutral-700 rounded-2xl p-8 text-neutral-400">
              Loading your mock feed...
            </div>
          ) : currentPost ? (
            <div className="border border-neutral-700 rounded-2xl p-8 min-h-[420px] flex flex-col justify-between">
              <div>
                <div className="text-sm text-neutral-400 mb-3">
                  Mock short-form post · {interactions.length + 1} of {catalogSize ?? "?"}
                </div>
                <h2 className="text-4xl font-semibold mb-4">
                  {currentPost.title}
                </h2>

                <div className="flex flex-wrap gap-2 mb-4">
                  {currentPost.tags.map((tag) => (
                    <span
                      key={tag}
                      className="px-3 py-1 rounded-full bg-neutral-800 text-sm"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>

                <p className="text-neutral-400">
                  Tone: {currentPost.tone} · Intensity: {currentPost.intensity}
                  /5
                </p>
              </div>

              <div className="flex gap-3 mt-8">
                <button
                  onClick={() => handleAction("like")}
                  disabled={loadingAction}
                  className="px-5 py-3 rounded-xl bg-white text-black font-medium disabled:opacity-50"
                >
                  Like
                </button>
                <button
                  onClick={() => handleAction("skip")}
                  disabled={loadingAction}
                  className="px-5 py-3 rounded-xl bg-neutral-800 disabled:opacity-50"
                >
                  Skip
                </button>
                <button
                  onClick={() => handleAction("not_interested")}
                  disabled={loadingAction}
                  className="px-5 py-3 rounded-xl bg-neutral-800 disabled:opacity-50"
                >
                  Not interested
                </button>
              </div>
            </div>
          ) : (
            <div className="border border-neutral-700 rounded-2xl p-8">
              <h2 className="text-2xl font-semibold mb-2">Feed complete</h2>
              <p className="text-neutral-400">
                You have seen all mock posts. Run an audit below to summarize
                your session and review your visible profile.
              </p>
            </div>
          )}
          </section>

          <aside className="bg-neutral-900 rounded-2xl p-6 space-y-6 md:self-start">
            <div>
              <h2 className="text-xl font-semibold mb-3">Visible User Model</h2>

              {Object.keys(profile).length === 0 ? (
                <p className="text-neutral-400">
                  Interact with posts to let the algorithm form a profile.
                </p>
              ) : (
                <div className="space-y-3">
                  {Object.entries(profile)
                    .sort((a, b) => b[1] - a[1])
                    .map(([tag, value]) => (
                      <div key={tag}>
                        <div className="flex justify-between text-sm">
                          <span>{tag}</span>
                          <span>
                            {value > 0 ? "+" : ""}
                            {value.toFixed(1)}
                          </span>
                        </div>
                        <div className="h-2 bg-neutral-800 rounded">
                          <div
                            className={`h-2 rounded ${
                              value >= 0 ? "bg-white" : "bg-red-400"
                            }`}
                            style={{
                              width: `${Math.min(Math.abs(value) * 20, 100)}%`,
                            }}
                          />
                        </div>
                      </div>
                    ))}
                </div>
              )}
            </div>

            <div>
              <h2 className="text-xl font-semibold mb-3">
                Why this recommendation?
              </h2>
              {algorithmReason ? (
                <div className="space-y-3 text-sm">
                  <p className="text-neutral-200 leading-relaxed">
                    {algorithmReason.summary}
                  </p>
                  <p className="text-xs text-neutral-500">
                    Run a trace below for tag-level scoring, your last
                    action&apos;s impact, and the full ranking at the moment
                    this post was served.
                  </p>
                </div>
              ) : (
                <p className="text-neutral-400 text-sm">
                  No recommendation reason yet.
                </p>
              )}
            </div>
          </aside>
        </div>

        <section className="bg-neutral-900 rounded-2xl p-6">
          <h2 className="text-xl font-semibold mb-3">Deep dive</h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 max-w-2xl">
            <button
              onClick={showRecommendationTrace}
              disabled={!servedTrace}
              className={getDeepDiveButtonClass("trace")}
            >
              Trace this recommendation
            </button>

            <button
              onClick={runFeedAudit}
              disabled={auditLoading}
              className={getDeepDiveButtonClass("audit")}
            >
              {auditLoading
                ? "Auditing feed..."
                : "Audit my algorithm"}
            </button>
          </div>

          {(traceError || auditError) && (
            <div className="mt-3 space-y-1">
              {traceError &&
                (!showAnalysisPanel || analysisTab === "trace") && (
                  <p className="text-sm text-red-400">{traceError}</p>
                )}
              {auditError &&
                (!showAnalysisPanel || analysisTab === "audit") && (
                  <p className="text-sm text-red-400">{auditError}</p>
                )}
            </div>
          )}

          {showAnalysisPanel && (
            <>
            {analysisTab === "trace" && traceVisible && servedTrace && (
              <div className="space-y-6 mt-6">
                <p className="text-sm text-neutral-400">
                  {servedTrace.selected ? (
                    <>
                      Snapshot recorded when{" "}
                      <span className="text-neutral-200">
                        {servedTrace.selected.title}
                      </span>{" "}
                      was served, computed from your{" "}
                      {servedTrace.interaction_count} previous interaction
                      {servedTrace.interaction_count === 1 ? "" : "s"}.
                    </>
                  ) : (
                    <>
                      Feed complete: no post is being served, so there is no
                      recommendation to break down. Below is how your final
                      action changed your profile.
                    </>
                  )}{" "}
                  <span className="text-neutral-600">
                    Scoring: {servedTrace.scoring_version}
                  </span>
                </p>

                {servedTrace.selected && (
                  <div className="border border-neutral-800 rounded-2xl p-5">
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Current recommendation
                    </p>

                    <h3 className="text-xl font-semibold mt-2">
                      Score breakdown
                    </h3>

                    <p className="text-sm text-neutral-400 mt-1">
                      How each tag of this post contributed, using your profile
                      at the moment it was served. This is the detail behind the
                      &ldquo;Why this recommendation?&rdquo; summary. The total is a
                      heuristic affinity score, not a probability.
                    </p>

                    {servedTrace.interaction_count === 0 && (
                      <p className="text-sm text-neutral-400 mt-3">
                        Cold start: you have not interacted with anything yet, so
                        every tag contributes 0 and every post ties. Ties are broken
                        by post ID, which is why this post came first.
                      </p>
                    )}

                    <div className="mt-6 space-y-3">
                      {servedTrace.selected.contributions.map(
                        (contribution) => (
                          <div
                            key={contribution.tag}
                            className="flex items-center justify-between"
                          >
                            <span className="text-sm">{contribution.tag}</span>

                            <span
                              className={
                                contribution.contribution > 0
                                  ? "text-green-400"
                                  : contribution.contribution < 0
                                  ? "text-red-400"
                                  : "text-neutral-500"
                              }
                            >
                              {contribution.contribution > 0 ? "+" : ""}
                              {contribution.contribution}
                            </span>
                          </div>
                        )
                      )}
                    </div>

                    <div className="border-t border-neutral-800 mt-5 pt-4 flex justify-between">
                      <span className="text-sm text-neutral-400">
                        Total ranking score
                      </span>
                      <span className="font-semibold">
                        {servedTrace.selected.score}
                      </span>
                    </div>
                  </div>
                )}

                {servedTrace.impact && (
                  <div className="border border-neutral-800 rounded-2xl p-5">
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Last interaction only
                    </p>

                    <h3 className="text-xl font-semibold mt-2">
                      Last interaction impact
                    </h3>

                    <p className="text-sm text-neutral-400 mt-1">
                      What changed from your most recent action alone, before
                      vs. after that single like, skip, or not interested.
                    </p>

                    <div className="mt-6 grid grid-cols-1 lg:grid-cols-[1fr_auto_1fr_auto_1fr] gap-6 lg:gap-4 items-start">
                      <div>
                        <p className="text-xs uppercase tracking-wider text-neutral-500">
                          Your last action
                        </p>

                        <p className="mt-3 text-lg">
                          <span className="capitalize font-medium">
                            {servedTrace.impact.interaction.action.replace(
                              "_",
                              " "
                            )}
                          </span>
                          {" · "}
                          <span className="text-neutral-300">
                            {servedTrace.impact.interaction.title}
                          </span>
                        </p>
                      </div>

                      <div className="hidden lg:flex items-center justify-center text-neutral-600 text-2xl pt-8">
                        →
                      </div>

                      <div>
                        <p className="text-xs uppercase tracking-wider text-neutral-500">
                          Profile change from this action
                        </p>

                        <div className="mt-4 space-y-3">
                          {servedTrace.impact.profile_changes.map(
                            (change) => (
                              <div
                                key={change.tag}
                                className="flex items-center justify-between gap-4"
                              >
                                <span className="text-sm">{change.tag}</span>

                                <div className="flex items-center gap-2 font-mono text-sm">
                                  <span className="text-neutral-500">
                                    {change.before}
                                  </span>
                                  <span className="text-neutral-600">→</span>
                                  <span>{change.after}</span>
                                  <span
                                    className={
                                      change.delta > 0
                                        ? "text-green-400"
                                        : change.delta < 0
                                        ? "text-red-400"
                                        : "text-neutral-500"
                                    }
                                  >
                                    {change.delta > 0 ? "+" : ""}
                                    {change.delta}
                                  </span>
                                </div>
                              </div>
                            )
                          )}
                        </div>
                      </div>

                      <div className="hidden lg:flex items-center justify-center text-neutral-600 text-2xl pt-8">
                        →
                      </div>

                      <div>
                        <p className="text-xs uppercase tracking-wider text-neutral-500">
                          Biggest shifts from this action
                        </p>

                        <div className="mt-4 space-y-3">
                          {servedTrace.impact.candidate_changes.length === 0 && (
                            <p className="text-sm text-neutral-500">
                              No unseen posts remain, so there is nothing left
                              to re-rank.
                            </p>
                          )}
                          {servedTrace.impact.candidate_changes
                            .slice(0, 5)
                            .map((candidate) => (
                              <div
                                key={candidate.post_id}
                                className="flex items-start justify-between gap-4"
                              >
                                <div>
                                  <p className="text-sm">{candidate.title}</p>
                                  <p className="text-xs text-neutral-500 mt-1 font-mono">
                                    {candidate.before_score} →{" "}
                                    {candidate.after_score}
                                  </p>
                                </div>

                                <div className="text-sm shrink-0">
                                  {candidate.rank_change > 0 && (
                                    <span className="text-green-400">
                                      ↑ {candidate.rank_change}
                                    </span>
                                  )}

                                  {candidate.rank_change < 0 && (
                                    <span className="text-red-400">
                                      ↓ {Math.abs(candidate.rank_change)}
                                    </span>
                                  )}

                                  {candidate.rank_change === 0 && (
                                    <span className="text-neutral-600">—</span>
                                  )}
                                </div>
                              </div>
                            ))}
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {servedTrace.selected && servedTrace.candidates.length > 0 && (
                  <div className="border border-neutral-800 rounded-2xl p-5">
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Serve-time snapshot
                    </p>

                    <h3 className="text-xl font-semibold mt-2">
                      Ranking when this post was served
                    </h3>

                    <p className="text-sm text-neutral-400 mt-1">
                      Every post you had not seen yet, ranked by your full
                      profile at that moment. The top entry is the post on
                      screen. This is a record of the decision, not a forecast:
                      what comes next depends on your next action.
                    </p>

                    <div className="mt-4 space-y-2">
                      {servedTrace.candidates.map(
                        (candidate, index) => {
                          const highestScore =
                            servedTrace.candidates[0]?.score || 1;

                          const width =
                            highestScore > 0
                              ? Math.max(
                                  0,
                                  (candidate.score / highestScore) * 100
                                )
                              : 0;

                          const isServed =
                            candidate.post_id === servedTrace.selected?.post_id;

                          return (
                            <div
                              key={candidate.post_id}
                              className="py-3 border-b border-neutral-900 last:border-b-0"
                            >
                              <div className="flex justify-between gap-3">
                                <div className="flex gap-3 items-center min-w-0">
                                  <span className="text-neutral-600">
                                    {index + 1}
                                  </span>
                                  <span className="text-sm">
                                    {candidate.title}
                                  </span>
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

                              <div className="h-1 bg-neutral-900 rounded mt-2">
                                <div
                                  className={`h-1 rounded ${
                                    isServed ? "bg-white" : "bg-neutral-500"
                                  }`}
                                  style={{ width: `${width}%` }}
                                />
                              </div>
                            </div>
                          );
                        }
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            {analysisTab === "audit" && feedAudit && (
              <div className="space-y-6 mt-6">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-6">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Feed diversity
                    </p>

                    <p className="text-4xl font-semibold mt-1">
                      {feedAudit.metrics.diversity_score}
                    </p>

                    <div className="h-2 bg-neutral-800 rounded mt-2">
                      <div
                        className="h-2 bg-white rounded"
                        style={{
                          width: `${feedAudit.metrics.diversity_score}%`,
                        }}
                      />
                    </div>
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Feed concentration
                    </p>

                    <p className="text-4xl font-semibold mt-1">
                      {feedAudit.metrics.concentration_score}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Dominant topic
                    </p>

                    <p className="text-xl mt-1">
                      {feedAudit.metrics.dominant_topic ?? "None yet"}
                    </p>
                  </div>
                </div>

                <div>
                  <h3 className="font-semibold">What the algorithm sees</h3>

                  <div className="mt-3 space-y-2">
                    {feedAudit.metrics.top_topics.map((topic) => (
                      <div
                        key={topic.topic}
                        className="flex justify-between text-sm"
                      >
                        <span>{topic.topic}</span>
                        <span className="text-neutral-400">
                          {topic.share}%
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="border-t border-neutral-800 pt-5">
                  <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
                    Claude interpretation
                  </p>

                  <p className="leading-relaxed text-neutral-200">
                    {feedAudit.ai_analysis.summary}
                  </p>
                </div>

                <div>
                  <p className="text-sm font-medium mb-2">Patterns detected</p>

                  <ul className="space-y-2 text-sm text-neutral-300">
                    {feedAudit.ai_analysis.dominant_patterns.map((pattern) => (
                      <li key={pattern}>• {pattern}</li>
                    ))}
                  </ul>
                </div>

                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-500">
                      Feed narrowing
                    </p>

                    <p className="text-lg capitalize mt-1">
                      {feedAudit.ai_analysis.narrowing_level}
                    </p>
                  </div>

                  <div>
                    <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
                      Change your feed
                    </p>

                    <p className="text-sm text-neutral-300">
                      {feedAudit.ai_analysis.suggested_action}
                    </p>
                  </div>
                </div>

                <div className="bg-neutral-950 p-4 rounded-xl">
                  <p className="text-xs uppercase tracking-wider text-neutral-500 mb-2">
                    Mirror
                  </p>

                  <p className="italic text-neutral-200">
                    {feedAudit.ai_analysis.user_reflection}
                  </p>
                </div>
              </div>
            )}
            </>
          )}
        </section>
      </div>
    </main>
  );
}
