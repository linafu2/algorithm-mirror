import { describe, expect, it, vi } from "vitest";

import { auditResponse, coldStartResponse, jsonResponse } from "@/test/fixtures";

import { ApiError, fetchAudit, fetchRecommendation, isAbortError } from "./api";

const HISTORY = [{ post_id: 1, action: "like" as const, title: "Trains" }];

describe("fetchRecommendation", () => {
  it("posts the history without display-only titles", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(coldStartResponse()));
    vi.stubGlobal("fetch", fetchMock);

    const data = await fetchRecommendation(HISTORY);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/recommend");
    expect(init.method).toBe("POST");
    expect(JSON.parse(init.body)).toEqual([{ post_id: 1, action: "like" }]);
    expect(data.next_post?.id).toBe(1);
  });

  it("throws an ApiError carrying the HTTP status on failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(jsonResponse({ detail: "bad" }, 422)));

    const error = await fetchRecommendation(HISTORY).catch((e) => e);

    expect(error).toBeInstanceOf(ApiError);
    expect(error.status).toBe(422);
  });

  it("forwards the abort signal", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(coldStartResponse()));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();

    await fetchRecommendation([], controller.signal);

    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal);
  });
});

describe("fetchAudit", () => {
  it("wraps the history in an interactions object", async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(auditResponse()));
    vi.stubGlobal("fetch", fetchMock);

    await fetchAudit(HISTORY);

    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://localhost:8000/audit");
    expect(JSON.parse(init.body)).toEqual({ interactions: HISTORY });
  });
});

describe("API_BASE_URL", () => {
  it("comes from NEXT_PUBLIC_API_URL without a trailing slash", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "https://api.mirror.example/");
    vi.resetModules();

    const { API_BASE_URL } = await import("./api");

    expect(API_BASE_URL).toBe("https://api.mirror.example");
  });

  it("falls back to localhost when the variable is empty", async () => {
    vi.stubEnv("NEXT_PUBLIC_API_URL", "");
    vi.resetModules();

    const { API_BASE_URL } = await import("./api");

    expect(API_BASE_URL).toBe("http://localhost:8000");
  });
});

describe("isAbortError", () => {
  it("recognises aborts and nothing else", () => {
    expect(isAbortError(new DOMException("aborted", "AbortError"))).toBe(true);
    expect(isAbortError(new Error("network"))).toBe(false);
  });
});
