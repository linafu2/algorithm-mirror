# TikTok embeds: research notes and curation guide

How Algorithm Mirror plays real short videos (Phase 2), what TikTok's official pages say, what was observed in practice, and what is still unresolved. Facts are separated from observations and from open questions on purpose.

_Pages read on 2026-12-29. TikTok updates these pages often; re-check them before relying on this file._

---

## 1. What the official documentation says

Sources:

- [Embed Player](https://developers.tiktok.com/doc/embed-player) (page dated 2026-12-16)
- [Embed Videos](https://developers.tiktok.com/doc/embed-videos) (2026-11-26)
- [Developer Terms of Service](https://www.tiktok.com/legal/page/global/tik-tok-developer-terms-of-service/en) (2025-12-26)
- [Terms of Service, US](https://www.tiktok.com/legal/terms-of-service) (2026-07-15)

**Which product.** The Embed Videos page (the oEmbed / `blockquote` embed) says it "will be deprecated soon" and recommends the Embed Player for new integrations. Algorithm Mirror uses the **Embed Player** only.

**Player URL.** `https://www.tiktok.com/player/v1/{video_id}`. The ID is the number at the end of a video URL such as `https://www.tiktok.com/@scout2015/video/6718335390845095173`.

**Options** (query parameters, `1` on / `0` off). The ones this app sets:

| Parameter | Default | App value | Why |
|---|---|---|---|
| `rel` | 1 | **0** | With 0, the end screen suggests the creator's own videos rather than TikTok-recommended ones. This keeps it clear which recommender chose what the user sees. |
| `description` | 0 | 0 | The app shows its own title and topics. |
| `music_info` | 0 | 0 | Same reason. |
| `autoplay` | 0 | 0 (default) | Browsers block unmuted autoplay, and an autoplay failure is reported as error 3002. |

**Messages** (`window.postMessage`). Messages have the form `{"x-tiktok-player": true, type, value}`.

- From the player to the page: `onPlayerReady`, `onStateChange` (-1 init, 0 ended, 1 playing, 2 paused, 3 buffering), `onCurrentTime` (`{currentTime, duration}`), `onMute`, `onVolumeChange`, `onPlayerError` (`{errorCode, errorType}`), and the deprecated `onError`.
- From the page to the player: `play`, `pause`, `seekTo`, `mute`, `unMute`.

**Error codes:**

| Code | Name | Meaning |
|---|---|---|
| 1001 | INVALID_VIDEO | No video with this ID |
| 2001 | SERVER_ERROR | TikTok's servers failed to serve it |
| 3001 | PLAYBACK_ERROR | Playback failed |
| 3002 | AUTOPLAY_ERROR | The browser blocked autoplay |

**Removed videos.** "If a video has been removed from the TikTok app, the same video in its embedded form on the web will no longer be accessible." Private accounts cannot be embedded.

**Usage limits.** "TikTok may apply usage limits to embedded players on a per-domain basis." No numbers are given.

---

## 2. Observed behavior (not documented)

Probed with TikTok's documentation example video and a made-up ID, in headless Chrome, on 2026-12-29:

- **`onPlayerReady` is not sent when a working video loads.** It arrived only after the viewer first clicked the player. `play` and `mute` commands sent before that were ignored. **Consequence:** "ready" can't be used to detect a working video; a load timeout based on it would flag every working video as broken. The app treats the iframe's `load` event as "loaded" and only an explicit `onPlayerError` as "broken".
- **Unknown ID:** the player sent `onPlayerError` `{errorCode: 1001, errorType: "INVALID_VIDEO"}` and the deprecated `onError` (value `1`). The app uses only `onPlayerError`.
- Messages come from origin `https://www.tiktok.com`, from the player's own iframe window, and include `"x-tiktok-player": true`.
- The player's page also posts unrelated string messages (`"[tea-sdk]ready"`, from an analytics SDK). The app's filter ignores anything that isn't the documented object envelope from that iframe.
- The player itself shows the creator's name and username and the TikTok logo.

---

## 3. Terms that bear on this project (reading notes, not legal advice)

What this project does to stay inside what the terms say:

| Terms point | Source | What Algorithm Mirror does |
|---|---|---|
| No commercial use of the developer services or TikTok content without consent | Developer Terms III.3(c); Terms of Service 3.4 | Non-commercial educational portfolio project. Revisit before any commercial use. |
| Don't remove or alter attributions or notices; don't superimpose brands or logos on developer content | Developer Terms III.3(n), III.3(t) | The official player is shown unmodified, with nothing drawn over it once loaded. The app adds a "Video by @creator on TikTok" link. |
| No scraping or automated extraction | Terms of Service 3.4 | Metadata is entered by hand by a curator. No oEmbed calls, no crawling. |
| Disclose your privacy practices to users | Developer Terms III.2(c) | A notice under each video says TikTok's player may collect data and links TikTok's Privacy Policy. Full privacy disclosures are planned for Phase 10. |
| Don't build profiles of individuals | Developer Terms III.3(h) | The app is stateless: the in-session profile exists only in the browser and lists the topic tags assigned by the curator. Playback telemetry (Phase 3) must be reviewed against this before it is built. |
| Don't download or rehost content | Project spec | Only IDs and attribution are stored. TikTok serves every video. |

**Unresolved** (none of the pages read answers these):

1. Whether the Developer Terms (which cover "TikTok Developer Services") apply to the Embed Player at all, and whether it requires app registration. Neither the Embed Player page nor the Developer Terms say.
2. The per-domain usage limits.
3. Whether the Commercial Terms, the Brand and Use Guidelines, or the Developer Policy Center add conditions. These were linked but not read.
4. Any terms specific to research or educational use, or to using embedded content in recommendation experiments.

**Before deploying publicly**, the owner should read the Developer Policy Center and the Commercial Terms, and resolve item 1.

---

## 4. Curation guide: adding a video

Videos live in [`backend/content/tiktok_videos.json`](../backend/content/tiktok_videos.json), a JSON list. The backend validates the file at startup and refuses to start with a message naming the bad entry.

```json
{
  "id": 101,
  "title": "Why some cities paint bike lanes green",
  "tags": ["urbanism", "transportation"],
  "tone": "educational",
  "intensity": 2,
  "media": {
    "provider": "tiktok",
    "video_id": "7123456789012345678",
    "creator": "creator_username",
    "source_url": "https://www.tiktok.com/@creator_username/video/7123456789012345678"
  }
}
```

The fields:

- **`id`**: unique across the whole catalog. The mock posts use 1–16, so start videos at 101.
- **`video_id`**: the number at the end of the video's URL, as a **string** in quotes. TikTok IDs are larger than JavaScript can represent exactly as numbers, and the validator rejects numbers.
- **`source_url`**: the canonical URL `https://www.tiktok.com/@{creator}/video/{video_id}`. Remove any `?…` query string that a copied link has. It must match `creator` and `video_id`.
- **`title`**: your own short, neutral summary of the video, not the creator's caption.
- **`tags`**: lowercase topic words that describe the video. Reuse the existing tags where they fit (see `catalog.py`), so videos and posts overlap and recommendations relate to each other.
- **`tone`, `intensity` (1–5)**: your judgment, the same as for the mock posts.

**Choose videos that:**

- are public, from public accounts, and allow embedding;
- match a topic in the catalog;
- are appropriate for a general audience.

Watch each video before writing its title and tags. The validator checks structure, not meaning.

**Check after editing:** run `pytest` (`test_shipped_video_file_is_valid…` loads the real file), start the app, and play each video in the feed.
