import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end smoke test of the full stack (real FastAPI backend + production
 * Next.js build). The backend is started with ANTHROPIC_API_KEY blanked, so
 * the suite never calls (or bills) Claude even if backend/.env has a key:
 * /audit returns real metrics with ai_status "not_configured". Claude's
 * successful and failing responses are mocked in the browser.
 *
 * With reuseExistingServer (local runs), an already-running backend is used
 * as is; stop it first if it has a key configured.
 *
 * Setup once:  npx playwright install chromium
 * Run:         npm run test:e2e
 *
 * Environment overrides:
 *   BACKEND_PYTHON      Python with backend deps (default: ../backend/venv/bin/python)
 *   PLAYWRIGHT_CHANNEL  e.g. "chrome" to use an installed Chrome instead of
 *                       Playwright's bundled Chromium
 */

const backendPython = process.env.BACKEND_PYTHON ?? "venv/bin/python";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false, // one shared backend; tests are fast anyway
  forbidOnly: !!process.env.CI, // a committed test.only would silently skip the rest
  retries: process.env.CI ? 1 : 0, // a retried pass is still reported as "flaky"
  reporter: process.env.CI ? [["list"], ["github"]] : [["list"]],
  use: {
    baseURL: "http://localhost:3000",
    channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    trace: "retain-on-failure",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"], viewport: { width: 1280, height: 900 } },
      grepInvert: /@mobile/,
    },
    {
      // 320 CSS px: the width WCAG 2.1 SC 1.4.10 (Reflow) requires content
      // to work at. The action buttons used to overflow the card here.
      name: "mobile",
      use: { ...devices["Pixel 7"], viewport: { width: 320, height: 640 } },
      grep: /@mobile/,
    },
  ],
  webServer: [
    {
      command: `${backendPython} -m uvicorn main:app --port 8000`,
      cwd: "../backend",
      // python-dotenv does not override variables that are already set.
      // An empty video catalog keeps these tests independent of curated
      // content (and of TikTok's servers); video UI is tested with stubs.
      env: { ANTHROPIC_API_KEY: "", VIDEO_CATALOG_PATH: "tests/fixtures/no_videos.json" },
      url: "http://127.0.0.1:8000/posts",
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: "npm run build && npm run start -- -p 3000",
      url: "http://localhost:3000",
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
    },
  ],
});
