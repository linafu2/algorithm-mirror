import { defineConfig, devices } from "@playwright/test";

/**
 * End-to-end smoke test of the full stack (real FastAPI backend + production
 * Next.js build). /audit is mocked in the browser so the suite never calls
 * Claude, needs no API key, and is deterministic.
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
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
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
