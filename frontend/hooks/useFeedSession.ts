"use client";

import { useCallback, useEffect, useState } from "react";

import { API_BASE_URL, fetchRecommendation, isAbortError } from "@/lib/api";
import type {
  ActionType,
  AlgorithmReason,
  Interaction,
  Post,
  RecommendationTrace,
  RecommendResponse,
} from "@/lib/types";

export type FeedSession = {
  currentPost: Post | null;
  interactions: Interaction[];
  profile: Record<string, number>;
  reason: AlgorithmReason | null;
  // Invariant: servedTrace is always the snapshot that explains currentPost.
  servedTrace: RecommendationTrace | null;
  catalogSize: number | null;
  loadingFeed: boolean;
  loadingAction: boolean;
  error: string;
  act: (action: ActionType) => Promise<void>;
};

/**
 * The recommendation session: interaction history plus the latest served
 * recommendation. All recommendation state changes go through here.
 */
export function useFeedSession(): FeedSession {
  const [currentPost, setCurrentPost] = useState<Post | null>(null);
  const [interactions, setInteractions] = useState<Interaction[]>([]);
  const [profile, setProfile] = useState<Record<string, number>>({});
  const [reason, setReason] = useState<AlgorithmReason | null>(null);
  const [servedTrace, setServedTrace] = useState<RecommendationTrace | null>(null);
  const [catalogSize, setCatalogSize] = useState<number | null>(null);
  const [loadingFeed, setLoadingFeed] = useState(true);
  const [loadingAction, setLoadingAction] = useState(false);
  const [error, setError] = useState("");

  // Apply one /recommend response atomically: the served post, the sidebar
  // explanation, and the trace snapshot always come from the same response.
  const applyRecommendation = useCallback((data: RecommendResponse) => {
    setCurrentPost(data.next_post);
    setProfile(data.profile);
    setReason(data.reason);
    setServedTrace(data.trace);
    setCatalogSize(data.catalog_size);
  }, []);

  useEffect(() => {
    const controller = new AbortController();

    fetchRecommendation([], controller.signal)
      .then(applyRecommendation)
      .catch((err) => {
        if (!isAbortError(err)) {
          setError(`Could not connect to the backend at ${API_BASE_URL}.`);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoadingFeed(false);
      });

    return () => controller.abort();
  }, [applyRecommendation]);

  async function act(action: ActionType) {
    if (!currentPost || loadingAction) return;

    setLoadingAction(true);
    setError("");

    const updatedInteractions: Interaction[] = [
      ...interactions,
      { post_id: currentPost.id, action, title: currentPost.title },
    ];

    try {
      const data = await fetchRecommendation(updatedInteractions);
      // Commit the interaction only once the backend has accepted it, so a
      // failed request can never record the same post twice on retry.
      setInteractions(updatedInteractions);
      applyRecommendation(data);
    } catch {
      setError(
        "Something went wrong updating your feed. Your last action was not recorded, so please try again."
      );
    } finally {
      setLoadingAction(false);
    }
  }

  return {
    currentPost,
    interactions,
    profile,
    reason,
    servedTrace,
    catalogSize,
    loadingFeed,
    loadingAction,
    error,
    act,
  };
}
