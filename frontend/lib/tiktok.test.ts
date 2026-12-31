import { describe, expect, it } from "vitest";

import {
  asPlayerError,
  describePlayerError,
  isFatalPlayerError,
  parsePlayerMessage,
  playerUrl,
  TIKTOK_ORIGIN,
} from "./tiktok";

const playerWindow = {} as Window;
const otherWindow = {} as Window;

function message(data: unknown, overrides: Partial<MessageEventInit> = {}) {
  return new MessageEvent("message", {
    data,
    origin: TIKTOK_ORIGIN,
    source: playerWindow as MessageEventSource,
    ...overrides,
  });
}

const envelope = (type: string, value?: unknown) => ({ "x-tiktok-player": true, type, value });

describe("playerUrl", () => {
  it("uses the documented player URL with the app's options", () => {
    const url = new URL(playerUrl("6718335390845095173"));

    expect(url.origin + url.pathname).toBe("https://www.tiktok.com/player/v1/6718335390845095173");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      rel: "0",
      description: "0",
      music_info: "0",
    });
  });

  it("keeps IDs beyond Number.MAX_SAFE_INTEGER exact", () => {
    expect(Number("6718335390845095173").toString()).not.toBe("6718335390845095173");
    expect(playerUrl("6718335390845095173")).toContain("/6718335390845095173?");
  });

  it("cannot be steered to another path", () => {
    expect(new URL(playerUrl("1/../../evil")).pathname).toBe("/player/v1/1%2F..%2F..%2Fevil");
  });
});

describe("parsePlayerMessage", () => {
  it("accepts the documented envelope from this player", () => {
    expect(parsePlayerMessage(message(envelope("onStateChange", 1)), playerWindow)).toEqual({
      type: "onStateChange",
      value: 1,
    });
  });

  it.each([
    ["another origin", message(envelope("onPlayerError"), { origin: "https://evil.example" })],
    ["another iframe", message(envelope("onPlayerError"), { source: otherWindow as MessageEventSource })],
    ["a plain string (observed analytics chatter)", message("[tea-sdk]ready")],
    ["a missing marker", message({ type: "onPlayerError" })],
    ["a non-string type", message({ "x-tiktok-player": true, type: 5 })],
    ["null data", message(null)],
  ])("rejects %s", (_, event) => {
    expect(parsePlayerMessage(event, playerWindow)).toBeNull();
  });

  it("rejects everything before the iframe exists", () => {
    expect(parsePlayerMessage(message(envelope("onPlayerReady")), null)).toBeNull();
  });
});

describe("player errors", () => {
  it("reads the observed onPlayerError payload", () => {
    const error = asPlayerError({ type: "onPlayerError", value: { errorCode: 1001, errorType: "INVALID_VIDEO" } });

    expect(error).toEqual({ errorCode: 1001, errorType: "INVALID_VIDEO" });
    expect(describePlayerError(error!)).toMatch(/unavailable/);
    expect(isFatalPlayerError(error!)).toBe(true);
  });

  it("ignores other messages and malformed payloads", () => {
    expect(asPlayerError({ type: "onError", value: 1 })).toBeNull(); // deprecated duplicate
    expect(asPlayerError({ type: "onPlayerError", value: null })).toBeNull();
    expect(asPlayerError({ type: "onPlayerError", value: { errorCode: "1001" } })).toBeNull();
  });

  it("treats a blocked autoplay as non-fatal and unknown codes generically", () => {
    expect(isFatalPlayerError({ errorCode: 3002, errorType: "AUTOPLAY_ERROR" })).toBe(false);
    expect(describePlayerError({ errorCode: 9999, errorType: "NEW" })).toBe("This video couldn't be loaded.");
  });
});
