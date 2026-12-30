// TypeScript mirror of the backend's response contracts.
// Source of truth: backend/main.py (routes), backend/catalog.py (posts), backend/rec_trace.py (trace,
// reason, impact), backend/audit.py (metrics), backend/llm.py (FeedAudit).

export type ActionType = "like" | "skip" | "not_interested";

// Where a video post's video lives (backend/catalog.py TikTokMedia).
export type Media = {
  provider: "tiktok";
  video_id: string; // a string on purpose: TikTok IDs exceed Number.MAX_SAFE_INTEGER
  creator: string; // TikTok username, without "@"
  source_url: string; // canonical https://www.tiktok.com/@creator/video/id
};

export type Post = {
  id: number;
  title: string;
  tags: string[];
  tone: string;
  intensity: number;
  media?: Media; // absent for the mock text posts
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

export type TopicShare = {
  topic: string;
  share: number; // percent of posts, each post split evenly across its tags
  post_count: number; // posts carrying this tag
};

export type PostSetSummary = {
  post_count: number;
  min_posts: number;
  sufficient_data: boolean;
  topics: TopicShare[];
  dominant_topic: string | null;
  dominant_share: number | null;
  effective_topics: number | null; // null when post_count < min_posts
};

export type NarrowingLevel = "low" | "moderate" | "high";

export type Narrowing = {
  level: NarrowingLevel | null; // null when it cannot be measured; see reason
  more_varied_random_pct: number | null;
  random_median_effective_topics: number | null;
  baseline_samples: number;
  baseline_seed: number;
  thresholds: { high: number; moderate: number };
  reason: string | null;
};

// Deterministic: computed by backend/audit.py, never by Claude.
export type FeedMetrics = {
  interaction_count: number;
  catalog_topic_count: number;
  exposure: PostSetSummary; // everything the recommender showed
  liked: PostSetSummary; // posts with a positive action
  narrowing: Narrowing;
  limitations: string[];
};

export type FeedAuditAnalysis = {
  summary: string;
  dominant_patterns: string[];
  user_reflection: string;
  suggested_action: string;
};

export type AIStatus = "ok" | "not_configured" | "failed";

export type AuditResponse = {
  metrics: FeedMetrics;
  ai_analysis: FeedAuditAnalysis | null; // null unless ai_status is "ok"
  ai_status: AIStatus;
  ai_message: string | null;
};
