// TikTok Embed Player integration (https://developers.tiktok.com/doc/embed-player).
// Observed behavior that the docs don't state is recorded in docs/tiktok-embed.md.

export const TIKTOK_ORIGIN = "https://www.tiktok.com";

// Documented player options. Defaults are kept except:
// - rel=0: the end screen suggests the creator's own videos instead of
//   TikTok-recommended ones, so it's always clear which recommender chose
//   what the user sees.
// - description=0, music_info=0 (already the default): the app shows its own
//   title and topics next to the player.
// autoplay stays off (default): browsers block unmuted autoplay anyway.
const PLAYER_PARAMS = { rel: "0", description: "0", music_info: "0" } as const;

export function playerUrl(videoId: string): string {
  const query = new URLSearchParams(PLAYER_PARAMS).toString();
  return `${TIKTOK_ORIGIN}/player/v1/${encodeURIComponent(videoId)}?${query}`;
}

export type PlayerMessage = { type: string; value: unknown };

/**
 * Accept a message only if it comes from TikTok's origin, from THIS player's
 * iframe, and has the documented envelope ({"x-tiktok-player": true, type}).
 * The player's page also posts unrelated strings (e.g. analytics SDK
 * notices), which are ignored.
 */
export function parsePlayerMessage(
  event: MessageEvent,
  playerWindow: Window | null
): PlayerMessage | null {
  if (event.origin !== TIKTOK_ORIGIN) return null;
  if (!playerWindow || event.source !== playerWindow) return null;

  const data: unknown = event.data;
  if (typeof data !== "object" || data === null) return null;
  const record = data as Record<string, unknown>;
  if (record["x-tiktok-player"] !== true || typeof record.type !== "string") return null;

  return { type: record.type, value: record.value };
}

export type PlayerError = { errorCode: number; errorType: string };

export function asPlayerError(message: PlayerMessage): PlayerError | null {
  if (message.type !== "onPlayerError") return null;
  const value = message.value as Partial<PlayerError> | null;
  if (typeof value?.errorCode !== "number") return null;
  return { errorCode: value.errorCode, errorType: String(value.errorType ?? "") };
}

// Documented error codes. 3002 (autoplay blocked) is not fatal: the user can
// still press play, and this app never requests autoplay.
const ERROR_TEXT: Record<number, string> = {
  1001: "This video is unavailable. It may have been removed or made private.",
  2001: "TikTok couldn't serve this video right now.",
  3001: "This video couldn't be played in your browser.",
};

export function isFatalPlayerError(error: PlayerError): boolean {
  return error.errorCode !== 3002;
}

export function describePlayerError(error: PlayerError): string {
  return ERROR_TEXT[error.errorCode] ?? "This video couldn't be loaded.";
}
