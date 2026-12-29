// TypeScript mirror of the backend's response contracts.
// Source of truth: backend/main.py (routes), backend/rec_trace.py (trace,
// reason, impact), backend/audit.py (metrics), backend/llm.py (FeedAudit).

export type ActionType = "like" | "skip" | "not_interested";

export type Post = {
  id: number;
  title: string;
  tags: string[];
  tone: string;
  intensity: number;
};

export type Interaction = {
  post_id: number;
  action: ActionType;
  title: string;
};

export type AlgorithmReason = {
  summary: string;
  score: number;
  matched_tags: string[];
  tag_scores: Record<string, number>;
};

export type TraceContribution = {
  tag: string;
  contribution: number;
};

export type TraceCandidate = {
  post_id: number;
  title: string;
  tags: string[];
  score: number;
  contributions: TraceContribution[];
};

export type ProfileChange = {
  tag: string;
  before: number;
  after: number;
  delta: number;
};

export type CandidateChange = {
  post_id: number;
  title: string;
  before_score: number;
  after_score: number;
  score_delta: number;
  before_rank: number;
  after_rank: number;
  rank_change: number; // positive = moved up
};

export type InteractionImpact = {
  interaction: {
    post_id: number;
    title: string;
    action: ActionType;
  };
  profile_changes: ProfileChange[];
  candidate_changes: CandidateChange[];
};

// Serve-time snapshot returned by /recommend alongside the post it explains.
export type RecommendationTrace = {
  scoring_version: string;
  interaction_count: number;
  profile: Record<string, number>;
  selected: TraceCandidate | null;
  candidates: TraceCandidate[]; // ranking when `selected` was served
  reason: AlgorithmReason;
  impact: InteractionImpact | null;
};

export type RecommendResponse = {
  next_post: Post | null;
  profile: Record<string, number>;
  reason: AlgorithmReason;
  trace: RecommendationTrace;
  catalog_size: number;
};

export type FeedMetrics = {
  diversity_score: number;
  concentration_score: number;
  dominant_topic: string | null;
  top_topics: {
    topic: string;
    share: number;
  }[];
  interaction_count: number;
};

export type FeedAuditAnalysis = {
  summary: string;
  dominant_patterns: string[];
  narrowing_level: "low" | "moderate" | "high";
  user_reflection: string;
  suggested_action: string;
};

export type AuditResponse = {
  metrics: FeedMetrics;
  ai_analysis: FeedAuditAnalysis;
};
