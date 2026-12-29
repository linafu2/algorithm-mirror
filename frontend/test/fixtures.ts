// Hand-built API payloads shaped exactly like backend responses
// (see lib/types.ts). Values mirror real backend output for the mock catalog.

import type {
  AuditResponse,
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

export function auditResponse(): AuditResponse {
  return {
    metrics: {
      diversity_score: 100,
      concentration_score: 0,
      dominant_topic: "urbanism",
      top_topics: [
        { topic: "urbanism", share: 33.3 },
        { topic: "transportation", share: 33.3 },
        { topic: "policy", share: 33.3 },
      ],
      interaction_count: 1,
    },
    ai_analysis: {
      summary: "Your simulated profile leans toward urbanism content.",
      dominant_patterns: ["One like shaped three tags at once"],
      narrowing_level: "low",
      user_reflection: "Does one like reflect a lasting interest?",
      suggested_action: "Try liking a post from a different topic.",
    },
  };
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}
