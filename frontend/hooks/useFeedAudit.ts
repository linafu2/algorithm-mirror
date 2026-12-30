"use client";

import { useRef, useState } from "react";

import { fetchAudit, isAbortError } from "@/lib/api";
import type { AuditResponse, Interaction } from "@/lib/types";

type AuditState =
  | { forCount: number; status: "loading" }
  | { forCount: number; status: "success"; data: AuditResponse }
  | { forCount: number; status: "error"; error: string };

export type FeedAuditState = {
  data: AuditResponse | null;
  loading: boolean;
  error: string | null;
  run: () => Promise<void>;
};

/**
 * Feed audit for the CURRENT interaction history.
 *
 * Every audit result is tagged with the history length it was computed for
 * (`forCount`). The session history is append-only, so its length identifies
 * it. What is shown is derived at render time: a result whose `forCount` no
 * longer matches the current history is simply not displayed. That makes
 * stale responses harmless by construction, with no effect needed to "clear"
 * them after each action. In-flight requests are also aborted when a newer
 * audit starts, to save work.
 */
export function useFeedAudit(interactions: Interaction[]): FeedAuditState {
  const [state, setState] = useState<AuditState | null>(null);
  const controllerRef = useRef<AbortController | null>(null);

  const current = state?.forCount === interactions.length ? state : null;

  async function run() {
    if (interactions.length === 0) {
      setState({
        forCount: 0,
        status: "error",
        error: "Interact with a few posts before running an audit.",
      });
      return;
    }

    // Already computed or in flight for this exact history.
    if (current?.status === "success" || current?.status === "loading") return;

    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;

    const forCount = interactions.length;
    setState({ forCount, status: "loading" });

    // Only write a result if no newer audit has started since.
    const settle = (next: AuditState) =>
      setState((prev) => (prev?.forCount === forCount ? next : prev));

    try {
      const data = await fetchAudit(interactions, controller.signal);
      settle({ forCount, status: "success", data });
    } catch (err) {
      if (isAbortError(err)) return;
      console.error(err);
      settle({
        forCount,
        status: "error",
        error: "Something went wrong while auditing the feed.",
      });
    }
  }

  return {
    data: current?.status === "success" ? current.data : null,
    loading: current?.status === "loading",
    error: current?.status === "error" ? current.error : null,
    run,
  };
}
