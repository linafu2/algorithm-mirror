import type { ActionType, Post } from "@/lib/types";

import { TikTokPlayer } from "./TikTokPlayer";

type FeedProps = {
  loading: boolean;
  error: string;
  post: Post | null;
  position: number; // 1-based position of `post` in the session
  catalogSize: number | null;
  actionsDisabled: boolean;
  onAction: (action: ActionType) => void;
};

const ACTIONS: { action: ActionType; label: string; primary: boolean }[] = [
  { action: "like", label: "Like", primary: true },
  { action: "skip", label: "Skip", primary: false },
  { action: "not_interested", label: "Not interested", primary: false },
];

// Mock text posts render as a card; video posts add TikTok's embedded player.
export function Feed({
  loading,
  error,
  post,
  position,
  catalogSize,
  actionsDisabled,
  onAction,
}: FeedProps) {
  return (
    <>
      {error && (
        <div
          role="alert"
          className="mb-4 rounded-xl border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200"
        >
          {error}
        </div>
      )}

      {loading ? (
        <div className="border border-neutral-700 rounded-2xl p-8 text-neutral-400">
          Loading your mock feed...
        </div>
      ) : post ? (
        <article className="border border-neutral-700 rounded-2xl p-6 sm:p-8 min-h-[420px] flex flex-col justify-between">
          <div>
            <div className="text-sm text-neutral-400 mb-3">
              {post.media ? "TikTok video" : "Mock short-form post"} · {position} of{" "}
              {catalogSize ?? "?"}
            </div>
            <h2 className="text-3xl sm:text-4xl font-semibold mb-4 break-words">
              {post.title}
            </h2>

            {post.media && (
              <div className="mb-5">
                <TikTokPlayer key={post.id} media={post.media} title={post.title} />
                <p className="mt-3 text-sm text-neutral-300">
                  Video by{" "}
                  <a
                    href={post.media.source_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    @{post.media.creator} on TikTok
                  </a>
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  Played by TikTok&apos;s embedded player, so TikTok may collect data as
                  described in its{" "}
                  <a
                    href="https://www.tiktok.com/legal/privacy-policy"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline"
                  >
                    Privacy Policy
                  </a>
                  . Algorithm Mirror chose this video with its own transparent rules, not
                  TikTok&apos;s algorithm.
                </p>
              </div>
            )}

            <div className="flex flex-wrap gap-2 mb-4">
              {post.tags.map((tag) => (
                <span
                  key={tag}
                  className="px-3 py-1 rounded-full bg-neutral-800 text-sm"
                >
                  #{tag}
                </span>
              ))}
            </div>

            <p className="text-neutral-400">
              Tone: {post.tone} · Intensity: {post.intensity}/5
            </p>
          </div>

          {/* flex-wrap keeps the buttons inside the card on narrow screens */}
          <div className="flex flex-wrap gap-3 mt-8">
            {ACTIONS.map(({ action, label, primary }) => (
              <button
                key={action}
                type="button"
                onClick={() => onAction(action)}
                disabled={actionsDisabled}
                className={`px-5 py-3 rounded-xl disabled:opacity-50 ${
                  primary ? "bg-white text-black font-medium" : "bg-neutral-800"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </article>
      ) : (
        <div className="border border-neutral-700 rounded-2xl p-8">
          <h2 className="text-2xl font-semibold mb-2">Feed complete</h2>
          <p className="text-neutral-400">
            You have seen every post. Run an audit below to summarize your
            session and review your visible profile.
          </p>
        </div>
      )}
    </>
  );
}
