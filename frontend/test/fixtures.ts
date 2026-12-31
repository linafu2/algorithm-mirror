// Hand-built API payloads shaped exactly like backend responses
// (see lib/types.ts). Values mirror real backend output for the mock catalog.

import type {
  AuditResponse,
  FeedMetrics,
  InteractionImpact,
  Post,
  RecommendationTrace,
  RecommendResponse,
  TraceCandidate,
} from "@/lib/types";

export const TRAINS: Post = {
  id: 1,
  title: "Why cities should build more trains",
  tags: ["urbanism", "transportation", "policy"],
  tone: "educational",
  intensity: 2,
};

export const BOSTON: Post = {
  id: 9,
  title: "Why Boston keeps redesigning its streets",
  tags: ["urbanism", "transportation", "policy"],
  tone: "analytical",
  intensity: 2,
};

export const CAT: Post = {
  id: 3,
  title: "A cat slowly knocking over a glass",
  tags: ["animals", "humor"],
  tone: "funny",
  intensity: 1,
};

// A video post. The ID is TikTok's own documentation example; it's far above
// Number.MAX_SAFE_INTEGER, which is why IDs are strings.
export const VIDEO: Post = {
  id: 101,
  title: "Why some cities paint bike lanes green",
  tags: ["urbanism", "transportation"],
  tone: "educational",
  intensity: 2,
  media: {
    provider: "tiktok",
    video_id: "6718335390845095173",
    creator: "scout2015",
    source_url: "https://www.tiktok.com/@scout2015/video/6718335390845095173",
  },
};

export function candidate(
  post: Post,
  profile: Record<string, number> = {}
): TraceCandidate {
  const contributions = post.tags.map((tag) => ({
    tag,
    contribution: profile[tag] ?? 0,
  }));
  return {
    post_id: post.id,
    title: post.title,
    tags: post.tags,
    score: contributions.reduce((sum, c) => sum + c.contribution, 0),
    contributions,
  };
}

function response(
  nextPost: Post | null,
  trace: RecommendationTrace,
  catalogSize = 16
): RecommendResponse {
  return {
    next_post: nextPost,
    profile: trace.profile,
    reason: trace.reason,
    trace,
    catalog_size: catalogSize,
  };
}

export function coldStartResponse(): RecommendResponse {
  const candidates = [candidate(TRAINS), candidate(CAT), candidate(BOSTON)];
  return response(TRAINS, {
    scoring_version: "tag-affinity-v1",
    interaction_count: 0,
    profile: {},
    selected: candidates[0],
    candidates,
    reason: {
      summary: "Cold start: no preferences yet, so this is the default first post.",
      score: 0,
      matched_tags: TRAINS.tags,
      tag_scores: { urbanism: 0, transportation: 0, policy: 0 },
    },
    impact: null,
  });
}

const LIKED_PROFILE = { urbanism: 2, transportation: 2, policy: 2 };

export const LIKE_TRAINS_IMPACT: InteractionImpact = {
  interaction: { post_id: TRAINS.id, title: TRAINS.title, action: "like" },
  profile_changes: [
    { tag: "urbanism", before: 0, after: 2, delta: 2 },
    { tag: "transportation", before: 0, after: 2, delta: 2 },
    { tag: "policy", before: 0, after: 2, delta: 2 },
  ],
  candidate_changes: [
    {
      post_id: BOSTON.id,
      title: BOSTON.title,
      before_score: 0,
      after_score: 6,
      score_delta: 6,
      before_rank: 2,
      after_rank: 1,
      rank_change: 1,
    },
    {
      post_id: CAT.id,
      title: CAT.title,
      before_score: 0,
      after_score: 0,
      score_delta: 0,
      before_rank: 1,
      after_rank: 2,
      rank_change: -1,
    },
  ],
};

export function afterLikeResponse(): RecommendResponse {
  const candidates = [candidate(BOSTON, LIKED_PROFILE), candidate(CAT, LIKED_PROFILE)];
  return response(BOSTON, {
    scoring_version: "tag-affinity-v1",
    interaction_count: 1,
    profile: LIKED_PROFILE,
    selected: candidates[0],
    candidates,
    reason: {
      summary:
        "Recommended because you seem interested in urbanism, transportation, policy (combined score: 6).",
      score: 6,
      matched_tags: BOSTON.tags,
      tag_scores: LIKED_PROFILE,
    },
    impact: LIKE_TRAINS_IMPACT,
  });
}

export function afterSkipResponse(): RecommendResponse {
  const profile = { ...LIKED_PROFILE, urbanism: 1.5, transportation: 1.5, policy: 1.5 };
  const candidates = [candidate(CAT, profile)];
  return response(CAT, {
    scoring_version: "tag-affinity-v1",
    interaction_count: 2,
    profile,
    selected: candidates[0],
    candidates,
    reason: {
      summary: "No strong tag match yet; this post was chosen from the remaining pool.",
      score: 0,
      matched_tags: CAT.tags,
      tag_scores: { animals: 0, humor: 0 },
    },
    impact: {
      interaction: { post_id: BOSTON.id, title: BOSTON.title, action: "skip" },
      profile_changes: [
        { tag: "urbanism", before: 2, after: 1.5, delta: -0.5 },
        { tag: "transportation", before: 2, after: 1.5, delta: -0.5 },
        { tag: "policy", before: 2, after: 1.5, delta: -0.5 },
      ],
      candidate_changes: [],
    },
  });
}

export function exhaustedResponse(): RecommendResponse {
  return response(null, {
    scoring_version: "tag-affinity-v1",
    interaction_count: 16,
    profile: { animals: -2, humor: -2 },
    selected: null,
    candidates: [],
    reason: {
      summary: "No more posts available.",
      score: 0,
      matched_tags: [],
      tag_scores: {},
    },
    impact: {
      interaction: { post_id: CAT.id, title: CAT.title, action: "not_interested" },
      profile_changes: [
        { tag: "animals", before: 0, after: -2, delta: -2 },
        { tag: "humor", before: 0, after: -2, delta: -2 },
      ],
      candidate_changes: [],
    },
  });
}

// Metrics copied from backend/audit.py output for the history
// like 1, like 9, skip 14, like 2, like 11, not_interested 7.
export function auditMetrics(): FeedMetrics {
  return {
    interaction_count: 6,
    catalog_topic_count: 19,
    exposure: {
      post_count: 6,
      min_posts: 5,
      sufficient_data: true,
      topics: [
        { topic: "lifestyle", share: 25.0, post_count: 3 },
        { topic: "fashion", share: 16.7, post_count: 2 },
        { topic: "transportation", share: 16.7, post_count: 3 },
        { topic: "urbanism", share: 16.7, post_count: 3 },
        { topic: "policy", share: 11.1, post_count: 2 },
        { topic: "fitness", share: 8.3, post_count: 1 },
        { topic: "politics", share: 5.6, post_count: 1 },
      ],
      dominant_topic: "lifestyle",
      dominant_share: 25.0,
      effective_topics: 6.39,
    },
    liked: {
      post_count: 4,
      min_posts: 3,
      sufficient_data: true,
      topics: [
        { topic: "fashion", share: 25.0, post_count: 2 },
        { topic: "lifestyle", share: 25.0, post_count: 2 },
        { topic: "policy", share: 16.7, post_count: 2 },
        { topic: "transportation", share: 16.7, post_count: 2 },
        { topic: "urbanism", share: 16.7, post_count: 2 },
      ],
      dominant_topic: "fashion",
      dominant_share: 25.0,
      effective_topics: 4.9,
    },
    narrowing: {
      level: "high",
      more_varied_random_pct: 99.8,
      random_median_effective_topics: 11.12,
      baseline_samples: 2000,
      baseline_seed: 0,
      thresholds: { high: 90.0, moderate: 70.0 },
      reason: null,
    },
    limitations: [
      "Topics are the catalog's hand-assigned tags; they are a simplification of what posts are about.",
      "These metrics describe this simulated session only. They do not describe your real interests or any real platform.",
    ],
  };
}

// A one-interaction history: too little data for spread or narrowing.
export function smallAuditMetrics(): FeedMetrics {
  return {
    interaction_count: 1,
    catalog_topic_count: 19,
    exposure: {
      post_count: 1,
      min_posts: 5,
      sufficient_data: false,
      topics: [
        { topic: "policy", share: 33.3, post_count: 1 },
        { topic: "transportation", share: 33.3, post_count: 1 },
        { topic: "urbanism", share: 33.3, post_count: 1 },
      ],
      dominant_topic: "policy",
      dominant_share: 33.3,
      effective_topics: null,
    },
    liked: {
      post_count: 0,
      min_posts: 3,
      sufficient_data: false,
      topics: [],
      dominant_topic: null,
      dominant_share: null,
      effective_topics: null,
    },
    narrowing: {
      level: null,
      more_varied_random_pct: null,
      random_median_effective_topics: null,
      baseline_samples: 2000,
      baseline_seed: 0,
      thresholds: { high: 90.0, moderate: 70.0 },
      reason: "Needs at least 5 posts; 1 so far.",
    },
    limitations: ["These metrics describe this simulated session only."],
  };
}

export function auditResponse(overrides: Partial<AuditResponse> = {}): AuditResponse {
  return {
    metrics: auditMetrics(),
    ai_analysis: {
      summary: "Your simulated feed narrowed toward lifestyle and urbanism content.",
      dominant_patterns: ["Four likes reinforced overlapping tags"],
      user_reflection: "Does liking similar posts reflect a lasting interest?",
      suggested_action: "Try liking a post from a different topic.",
    },
    ai_status: "ok",
    ai_message: null,
    ...overrides,
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
