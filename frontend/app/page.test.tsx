/**
 * Integration tests: the real page, hooks, and components with only the
 * network mocked. These cover the user-visible guarantees of M1.1/M1.2.
 */

import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import type { AuditResponse, RecommendResponse } from "@/lib/types";
import {
  BOSTON,
  CAT,
  TRAINS,
  afterLikeResponse,
  afterSkipResponse,
  auditResponse,
  coldStartResponse,
  jsonResponse,
} from "@/test/fixtures";

import Home from "./page";

type Handler = (body: unknown) => Promise<Response> | Response;

/** Route fetch calls by path; record every request body. */
function mockBackend(handlers: { recommend: Handler[]; audit?: Handler[] }) {
  const queues = { recommend: [...handlers.recommend], audit: [...(handlers.audit ?? [])] };
  const calls: { path: string; body: unknown }[] = [];

  const fetchMock = vi.fn(async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname.slice(1) as "recommend" | "audit";
    const body = JSON.parse(String(init.body));
    calls.push({ path, body });
    const next = queues[path].shift();
    if (!next) throw new Error(`Unexpected ${path} request`);
    return next(body);
  });

  vi.stubGlobal("fetch", fetchMock);
  return { calls, fetchMock };
}

const ok = (data: RecommendResponse | AuditResponse) => () => jsonResponse(data);

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((r) => (resolve = r));
  return { promise, resolve };
}

async function renderLoaded() {
  render(<Home />);
  await screen.findByRole("heading", { name: TRAINS.title });
}

const postHeading = (title: string) => screen.findByRole("heading", { name: title });

describe("Home page", () => {
  it("serves the cold-start post and can explain it immediately", async () => {
    mockBackend({ recommend: [ok(coldStartResponse())] });
    await renderLoaded();

    expect(screen.getByText(/1 of 16/)).toBeInTheDocument();
    expect(screen.getByText(/Cold start: no preferences yet/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    expect(screen.getByText(/Ties are broken by post ID/)).toBeInTheDocument();
  });

  it("shows the causal chain from an action to the next served post", async () => {
    const { calls } = mockBackend({
      recommend: [ok(coldStartResponse()), ok(afterLikeResponse())],
    });
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));

    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    // Request carried the action; titles are not sent for scoring.
    expect(calls[1].body).toEqual([{ post_id: TRAINS.id, action: "like" }]);
    // The open panel belonged to the previous post, so it closed.
    expect(screen.queryByText("Score breakdown")).not.toBeInTheDocument();
    expect(screen.getByText("urbanism").closest("li")).toHaveTextContent("+2.0");

    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    expect(screen.getByText(/Snapshot recorded when/)).toHaveTextContent(BOSTON.title);
    expect(screen.getByRole("heading", { name: "Last interaction impact" })).toBeInTheDocument();
    expect(screen.getAllByTestId("ranking-row")[0]).toHaveTextContent(`${BOSTON.title}served`);
  });

  it("does not record an action whose request failed", async () => {
    const { calls } = mockBackend({
      recommend: [
        ok(coldStartResponse()),
        () => Promise.reject(new TypeError("Failed to fetch")),
        ok(afterLikeResponse()),
      ],
    });
    await renderLoaded();

    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("was not recorded");
    expect(screen.getByRole("heading", { name: TRAINS.title })).toBeInTheDocument();
    expect(screen.getByText(/1 of 16/)).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    // The retry sends the post exactly once.
    expect(calls[2].body).toEqual([{ post_id: TRAINS.id, action: "like" }]);
    expect(screen.getByText(/2 of 16/)).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  // React applies a click's state updates before handling the next click,
  // so the buttons are already disabled when a second click arrives.
  it("sends one request for a double click", async () => {
    const pending = deferred<Response>();
    const { fetchMock } = mockBackend({
      recommend: [ok(coldStartResponse()), () => pending.promise],
    });
    await renderLoaded();

    const like = screen.getByRole("button", { name: "Like" });
    fireEvent.click(like);
    fireEvent.click(like);

    await act(async () => pending.resolve(jsonResponse(afterLikeResponse())));
    await postHeading(BOSTON.title);
    expect(fetchMock).toHaveBeenCalledTimes(2); // initial load + one action
  });

  it("discards an audit that finishes after the history changed", async () => {
    const pendingAudit = deferred<Response>();
    const { calls } = mockBackend({
      recommend: [ok(coldStartResponse()), ok(afterLikeResponse()), ok(afterSkipResponse())],
      audit: [() => pendingAudit.promise, ok(auditResponse())],
    });
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));
    expect(screen.getByRole("button", { name: "Auditing feed..." })).toBeDisabled();

    // The user acts before the audit returns...
    await userEvent.click(screen.getByRole("button", { name: "Skip" }));
    await postHeading(CAT.title);
    // ...then the audit for the OLD history arrives.
    await act(async () => pendingAudit.resolve(jsonResponse(auditResponse())));

    expect(screen.queryByText("Claude interpretation")).not.toBeInTheDocument();

    // Auditing again must not reuse the stale result as a "cached" answer:
    // it requests a fresh audit for the current, longer history.
    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));
    await screen.findByText("Claude interpretation");
    const auditBodies = calls.filter((c) => c.path === "audit").map((c) => c.body);
    expect(auditBodies).toHaveLength(2);
    expect((auditBodies[1] as { interactions: unknown[] }).interactions).toHaveLength(2);
  });

  it("caches the audit for an unchanged history", async () => {
    const { fetchMock } = mockBackend({
      recommend: [ok(coldStartResponse()), ok(afterLikeResponse())],
      audit: [ok(auditResponse())],
    });
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));
    expect(await screen.findByText("Claude interpretation")).toBeInTheDocument();

    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    expect(screen.getByText("Claude interpretation")).toBeInTheDocument();
    expect(fetchMock).toHaveBeenCalledTimes(3); // 2 recommends + 1 audit
  });

  it("shows audit failures even when the trace panel was open", async () => {
    mockBackend({
      recommend: [ok(coldStartResponse()), ok(afterLikeResponse())],
      audit: [() => jsonResponse({ detail: "Feed audit failed" }, 502)],
    });
    vi.spyOn(console, "error").mockImplementation(() => {});
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    await userEvent.click(screen.getByRole("button", { name: "Trace this recommendation" }));
    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Something went wrong while auditing the feed."
    );
  });

  it("shows the metrics when Claude is not configured, without an error", async () => {
    mockBackend({
      recommend: [ok(coldStartResponse()), ok(afterLikeResponse())],
      audit: [
        ok(
          auditResponse({
            ai_status: "not_configured",
            ai_analysis: null,
            ai_message: "Claude interpretation is off because no ANTHROPIC_API_KEY is configured.",
          })
        ),
      ],
    });
    await renderLoaded();
    await userEvent.click(screen.getByRole("button", { name: "Like" }));
    await postHeading(BOSTON.title);

    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    expect(await screen.findByRole("region", { name: "Feed narrowing" })).toHaveTextContent("high");
    expect(screen.getByRole("status")).toHaveTextContent("no ANTHROPIC_API_KEY");
    expect(
      screen.queryByText("Something went wrong while auditing the feed.")
    ).not.toBeInTheDocument();
  });

  it("asks for interactions before auditing an empty history", async () => {
    const { fetchMock } = mockBackend({ recommend: [ok(coldStartResponse())] });
    await renderLoaded();

    await userEvent.click(screen.getByRole("button", { name: "Audit my algorithm" }));

    expect(screen.getByRole("alert")).toHaveTextContent("Interact with a few posts");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("reports an unreachable backend", async () => {
    mockBackend({ recommend: [() => Promise.reject(new TypeError("Failed to fetch"))] });
    render(<Home />);

    await waitFor(() =>
      expect(screen.getByRole("alert")).toHaveTextContent(
        "Could not connect to the backend at http://localhost:8000."
      )
    );
    expect(screen.getByRole("button", { name: "Trace this recommendation" })).toBeDisabled();
  });
});
