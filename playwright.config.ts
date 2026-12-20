import { defineConfig } from "@playwright/test";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./tests/e2e",
  workers: 1,
  forbidOnly: !!process.env.CI,
  timeout: 480_000,
  expect: { timeout: 30_000 },
  use: {
    baseURL,
    launchOptions: { executablePath: process.env.CHROMIUM_PATH },
    viewport: { width: 1440, height: 960 },
    actionTimeout: 40_000,
    navigationTimeout: 120_000,
    screenshot: "only-on-failure",
  },
});
