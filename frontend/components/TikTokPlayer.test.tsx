import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { TIKTOK_ORIGIN } from "@/lib/tiktok";
import { VIDEO } from "@/test/fixtures";

import { TikTokPlayer } from "./TikTokPlayer";

const media = VIDEO.media!;

function renderPlayer() {
  render(<TikTokPlayer media={media} title={VIDEO.title} />);
  return screen.getByTitle(`TikTok video by @scout2015: ${VIDEO.title}`) as HTMLIFrameElement;
}

function postFromPlayer(iframe: HTMLIFrameElement, data: unknown, origin = TIKTOK_ORIGIN) {
  act(() => {
    window.dispatchEvent(
      new MessageEvent("message", { data, origin, source: iframe.contentWindow as MessageEventSource })
    );
  });
}

const playerError = (errorCode: number, errorType: string) => ({
  "x-tiktok-player": true,
  type: "onPlayerError",
  value: { errorCode, errorType },
});

describe("TikTokPlayer", () => {
  afterEach(() => vi.restoreAllMocks());

  it("embeds the official player and shows loading until the iframe loads", () => {
    const iframe = renderPlayer();

    expect(iframe.src).toBe(
      "https://www.tiktok.com/player/v1/6718335390845095173?rel=0&description=0&music_info=0"
    );
    expect(screen.getByRole("status")).toHaveTextContent("Loading video...");

    fireEvent.load(iframe);
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("replaces the player with an explanation when the video is unavailable", () => {
    const iframe = renderPlayer();
    postFromPlayer(iframe, playerError(1001, "INVALID_VIDEO"));

    expect(screen.queryByTitle(/TikTok video by/)).not.toBeInTheDocument();
    expect(screen.getByRole("status")).toHaveTextContent("This video is unavailable.");
    expect(screen.getByRole("link", { name: "Open on TikTok" })).toHaveAttribute(
      "href",
      media.source_url
    );
  });

  it("keeps playing when only autoplay was blocked", () => {
    const iframe = renderPlayer();
    postFromPlayer(iframe, playerError(3002, "AUTOPLAY_ERROR"));

    expect(screen.getByTitle(/TikTok video by/)).toBeInTheDocument();
  });

  it("ignores errors that don't come from TikTok", () => {
    const iframe = renderPlayer();
    postFromPlayer(iframe, playerError(1001, "INVALID_VIDEO"), "https://evil.example");

    expect(screen.getByTitle(/TikTok video by/)).toBeInTheDocument();
  });

  it("removes the same message listener it added when unmounted", () => {
    const add = vi.spyOn(window, "addEventListener");
    const remove = vi.spyOn(window, "removeEventListener");
    const { unmount } = render(<TikTokPlayer media={media} title={VIDEO.title} />);

    const [, listener] = add.mock.calls.find(([type]) => type === "message")!;
    unmount();

    expect(remove).toHaveBeenCalledWith("message", listener);
  });
});
