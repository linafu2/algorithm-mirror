// Typed client for the Algorithm Mirror backend.

import type {
  AuditResponse,
  Interaction,
  RecommendResponse,
} from "./types";

// NEXT_PUBLIC_* variables are inlined at build time, so changing it requires
// a rebuild (or restarting `next dev`).
export const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export function isAbortError(error: unknown): boolean {
  return error instanceof DOMException && error.name === "AbortError";
}

async function postJson<T>(
  path: string,
  body: unknown,
  signal?: AbortSignal
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
    signal,
  });

  if (!response.ok) {
    throw new ApiError(`${path} failed with status ${response.status}`, response.status);
  }

  return (await response.json()) as T;
}

// Pure request: never touches React state, so a failure cannot leave the UI
// half-updated. Titles are display-only and not sent for scoring.
export function fetchRecommendation(
  interactions: Interaction[],
  signal?: AbortSignal
): Promise<RecommendResponse> {
  return postJson<RecommendResponse>(
    "/recommend",
    interactions.map(({ post_id, action }) => ({ post_id, action })),
    signal
  );
}

export function fetchAudit(
  interactions: Interaction[],
  signal?: AbortSignal
): Promise<AuditResponse> {
  return postJson<AuditResponse>("/audit", { interactions }, signal);
}
