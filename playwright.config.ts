import { defineConfig } from "@playwright/test";

/**
 * End-to-end tests for Workloop.
 *
 * Browser: when CDP_URL is set (or a Chromium answers on http://127.0.0.1:9222) the tests connect to it over CDP,
 * otherwise Playwright launches its own Chromium (CI: `npx playwright install --with-deps chromium`).
 * See tests/e2e/README.md.
 */
const baseURL = process.env.WORKLOOP_TEST_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "tests/e2e",
  testMatch: /.*\.spec\.ts/,
  globalSetup: "./tests/e2e/global-setup.ts",
  // One shared browser over CDP and one shared database: run files one after another.
  workers: 1,
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : [["list"]],
  outputDir: "test-results/e2e",
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    colorScheme: "light",
    locale: "en-US",
    timezoneId: "UTC",
    actionTimeout: 15_000,
    navigationTimeout: 45_000,
    trace: process.env.CI ? "retain-on-failure" : "off",
    screenshot: "off",
  },
});
