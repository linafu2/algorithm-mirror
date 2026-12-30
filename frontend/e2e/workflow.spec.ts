import { expect, test, type Page } from "@playwright/test";

import { auditResponse, coldStartResponse, TRAINS, VIDEO } from "../test/fixtures";

/**
 * Full-stack smoke test of the core learning loop:
 * action → profile change → re-ranking → explanation of the served post.
 */

const FIRST_POST = "Why cities should build more trains";
const AFTER_LIKE = "Why Boston keeps redesigning its streets";
const CATALOG_SIZE = 16;

const postHeading = (page: Page) => page.locator("article h2");
const counter = (page: Page) => page.getByText(/(Mock short-form post|TikTok video) · \d+ of/);
const traceButton = (page: Page) =>
  page.getByRole("button", { name: "Trace this recommendation" });
const rankingRows = (page: Page) => page.getByTestId("ranking-row");
// Next.js adds its own role="alert" route announcer, so match alerts by text.
const alert = (page: Page, text: string | RegExp) =>
  page.getByRole("alert").filter({ hasText: text });
const feedComplete = (page: Page) => page.getByRole("heading", { name: "Feed complete" });

async function open(page: Page) {
  await page.goto("/");
  await expect(postHeading(page)).toHaveText(FIRST_POST);
}

async function actAndWaitForNextPost(page: Page, action: string) {
  const before = await counter(page).innerText();
  await page.getByRole("button", { name: action, exact: true }).click();
  // Either the next post is served or the feed is complete.
  await expect(counter(page).or(feedComplete(page))).not.toHaveText(before);
}

test("cold start: the first post can be explained", async ({ page }) => {
  await open(page);
  await expect(counter(page)).toContainText(`1 of ${CATALOG_SIZE}`);

  await traceButton(page).click();

  await expect(page.getByText(/Ties are broken by post ID/)).toBeVisible();
  await expect(page.getByText("Last interaction impact")).toHaveCount(0);
  await expect(rankingRows(page)).toHaveCount(CATALOG_SIZE);
  await expect(rankingRows(page).first()).toContainText(`${FIRST_POST}served`);
});

test("a like visibly changes the profile, the ranking, and the next post", async ({ page }) => {
  const traceCalls: string[] = [];
  page.on("request", (r) => r.url().endsWith("/trace") && traceCalls.push(r.url()));
  await open(page);

  await actAndWaitForNextPost(page, "Like");
  await expect(postHeading(page)).toHaveText(AFTER_LIKE);
  await traceButton(page).click();

  // The explanation is the snapshot of the post on screen.
  await expect(page.getByText(/Snapshot recorded when/)).toContainText(
    `${AFTER_LIKE} was served, computed from your 1 previous interaction.`
  );
  await expect(rankingRows(page).first()).toContainText(`${AFTER_LIKE}served`);

  // Causal chain: action → profile change → rank change.
  const impact = page.getByRole("region", { name: "Last interaction impact" });
  await expect(impact).toContainText(`Like · ${FIRST_POST}`);
  await expect(impact.getByRole("listitem").filter({ hasText: "urbanism" })).toContainText(
    "0→2+2"
  );
  await expect(impact.getByRole("listitem").filter({ hasText: AFTER_LIKE })).toContainText("↑");

  expect(traceCalls).toHaveLength(0); // UI never recomputes the trace
});

test("a failed request does not record the action", async ({ page }) => {
  await open(page);

  let failed = false;
  await page.route("**/recommend", (route) => {
    if (!failed) {
      failed = true;
      return route.abort();
    }
    return route.continue();
  });

  await page.getByRole("button", { name: "Skip" }).click();
  await expect(alert(page, "was not recorded")).toBeVisible();
  await expect(postHeading(page)).toHaveText(FIRST_POST);
  await expect(counter(page)).toContainText(`1 of ${CATALOG_SIZE}`);

  const retry = page.waitForRequest("**/recommend");
  await page.getByRole("button", { name: "Skip" }).click();
  const body = (await retry).postDataJSON();
  expect(body).toEqual([{ post_id: 1, action: "skip" }]);
  await expect(counter(page)).toContainText(`2 of ${CATALOG_SIZE}`);
});

test("an exhausted feed still explains the final action", async ({ page }) => {
  const histories: { post_id: number }[][] = [];
  page.on("request", (r) => r.url().endsWith("/recommend") && histories.push(r.postDataJSON()));
  await open(page);

  for (let i = 0; i < CATALOG_SIZE; i++) {
    await actAndWaitForNextPost(page, i % 2 ? "Not interested" : "Skip");
  }

  await expect(feedComplete(page)).toBeVisible();
  await traceButton(page).click();
  await expect(page.getByText(/no post is being served/)).toBeVisible();
  await expect(page.getByText("Last interaction impact")).toBeVisible();
  await expect(page.getByText(/nothing left to re-rank/)).toBeVisible();

  const last = histories.at(-1)!;
  expect(new Set(last.map((i) => i.post_id)).size).toBe(CATALOG_SIZE);
});

test("the audit computes real metrics without Claude", async ({ page }) => {
  await open(page);
  // Liking every served post: the backend's own tests show this is "high"
  // narrowing at 5 posts (more_varied_random_pct 95.8).
  for (let i = 0; i < 5; i++) {
    await actAndWaitForNextPost(page, "Like");
  }

  await page.getByRole("button", { name: "Audit my algorithm" }).click();

  const narrowing = page.getByRole("region", { name: "Feed narrowing" });
  await expect(narrowing).toContainText("high");
  await expect(narrowing).toContainText("95.8% of random feeds with the same 5 posts");
  await expect(page.getByRole("region", { name: "What you liked" })).toContainText(
    "5 posts you liked."
  );
  await expect(page.getByRole("status")).toContainText("no ANTHROPIC_API_KEY is configured");
});

test("the audit renders Claude results and failures (Claude mocked)", async ({ page }) => {
  let respondWithError = false;
  await page.route("**/audit", (route) =>
    respondWithError
      ? route.fulfill({ status: 502, json: { detail: "Bad gateway" } })
      : route.fulfill({
          json: auditResponse({
            ai_analysis: {
              summary: "Mocked interpretation.",
              dominant_patterns: ["Mocked pattern"],
              user_reflection: "Mocked reflection?",
              suggested_action: "Mocked action.",
            },
          }),
        })
  );
  await open(page);
  await actAndWaitForNextPost(page, "Like");

  await page.getByRole("button", { name: "Audit my algorithm" }).click();
  await expect(page.getByText("Mocked interpretation.")).toBeVisible();

  // A transport-level failure (not a Claude failure, which returns 200).
  respondWithError = true;
  await actAndWaitForNextPost(page, "Skip");
  await traceButton(page).click();
  await page.getByRole("button", { name: "Audit my algorithm" }).click();
  await expect(alert(page, "Something went wrong while auditing")).toBeVisible();
});

// TikTok's player is replaced by a stub served at its real URL, so the app's
// origin and source checks run as in production, and CI never contacts TikTok.
async function stubTikTokPlayer(page: Page, script = "") {
  await page.route("https://www.tiktok.com/**", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: `<body style="background:#222;color:#fff">stub player<script>${script}</script></body>`,
    })
  );
}

async function serveVideoFirst(page: Page) {
  const bodies: unknown[] = [];
  let calls = 0;
  await page.route("**/recommend", (route) => {
    bodies.push(route.request().postDataJSON());
    const post = calls++ === 0 ? VIDEO : TRAINS;
    return route.fulfill({ json: { ...coldStartResponse(), next_post: post } });
  });
  return bodies;
}

test("a video post plays in TikTok's embedded player", async ({ page }) => {
  await stubTikTokPlayer(page);
  await serveVideoFirst(page);
  await page.goto("/");

  const player = page.getByTitle(`TikTok video by @scout2015: ${VIDEO.title}`);
  await expect(player).toHaveAttribute("src", /\/player\/v1\/6718335390845095173\?rel=0/);
  await expect(player.contentFrame().getByText("stub player")).toBeVisible();
  await expect(page.getByText("Loading video...")).toBeHidden();
  await expect(page.getByRole("link", { name: "@scout2015 on TikTok" })).toBeVisible();
  await expect(page.getByText(/not TikTok.s algorithm/)).toBeVisible();
});

test("an unavailable video falls back without blocking the feed", async ({ page }) => {
  await stubTikTokPlayer(
    page,
    `parent.postMessage({"x-tiktok-player": true, type: "onPlayerError",
       value: {errorCode: 1001, errorType: "INVALID_VIDEO"}}, "*");`
  );
  const bodies = await serveVideoFirst(page);
  await page.goto("/");

  await expect(page.getByText("This video is unavailable.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open on TikTok" })).toBeVisible();

  await page.getByRole("button", { name: "Like", exact: true }).click();
  await expect(postHeading(page)).toHaveText(TRAINS.title);
  expect((bodies[1] as { post_id: number }[]).map((i) => i.post_id)).toEqual([VIDEO.id]);
});

test("@mobile layout keeps controls inside their containers at 320px", async ({ page }) => {
  await open(page);

  const card = await page.locator("article").boundingBox();
  for (const name of ["Like", "Skip", "Not interested"]) {
    const button = await page.getByRole("button", { name, exact: true }).boundingBox();
    expect(button!.x + button!.width).toBeLessThanOrEqual(card!.x + card!.width);
  }

  await traceButton(page).click();
  const servedRow = rankingRows(page).first();
  const badge = await servedRow.getByText("served", { exact: true }).boundingBox();
  const score = await servedRow.locator(".font-mono").boundingBox();
  expect(badge!.x + badge!.width).toBeLessThanOrEqual(score!.x);
});
