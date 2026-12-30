"use client";

import { useEffect, useRef, useState } from "react";

import {
  asPlayerError,
  describePlayerError,
  isFatalPlayerError,
  parsePlayerMessage,
  playerUrl,
  type PlayerError,
} from "@/lib/tiktok";
import type { Media } from "@/lib/types";

type TikTokPlayerProps = {
  media: Media;
  title: string;
};

/**
 * TikTok's official embed player for one video, with loading and error states.
 *
 * - "Loaded" is the iframe's load event. The player's own onPlayerReady
 *   message only arrives after the viewer first interacts with it, so it
 *   can't signal that a video works (see docs/tiktok-embed.md).
 * - An onPlayerError message replaces the player with an explanation and a
 *   link to the video on TikTok. The post's title and topics stay visible
 *   around it, so the viewer can still respond.
 *
 * Render with key={post.id}: a new video gets fresh state.
 */
export function TikTokPlayer({ media, title }: TikTokPlayerProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<PlayerError | null>(null);

  useEffect(() => {
    function onMessage(event: MessageEvent) {
      const message = parsePlayerMessage(event, iframeRef.current?.contentWindow ?? null);
      const playerError = message && asPlayerError(message);
      if (playerError && isFatalPlayerError(playerError)) setError(playerError);
    }
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, []);

  if (error) {
    return (
      <div
        role="status"
        className="mx-auto w-full max-w-[325px] rounded-xl border border-neutral-700 bg-neutral-900 p-5 text-sm"
      >
        <p className="text-neutral-200">{describePlayerError(error)}</p>
        <p className="mt-2 text-neutral-400">
          You can still respond using the title and topics shown here.
        </p>
        <a
          href={media.source_url}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 inline-block underline text-neutral-200"
        >
          Open on TikTok
        </a>
      </div>
    );
  }

  return (
    <div className="relative mx-auto aspect-[9/16] w-full max-w-[325px] overflow-hidden rounded-xl bg-neutral-900">
      {!loaded && (
        <div
          role="status"
          className="absolute inset-0 flex items-center justify-center text-sm text-neutral-400"
        >
          Loading video...
        </div>
      )}
      <iframe
        ref={iframeRef}
        src={playerUrl(media.video_id)}
        title={`TikTok video by @${media.creator}: ${title}`}
        allow="encrypted-media; fullscreen; picture-in-picture"
        allowFullScreen
        onLoad={() => setLoaded(true)}
        className="absolute inset-0 h-full w-full border-0"
      />
    </div>
  );
}
