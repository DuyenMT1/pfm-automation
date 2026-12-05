import { defineConfig, devices } from "@playwright/test";
import { environment } from "./config/env.js";

const mobileUiAndE2E = /.*\/tests\/(ui|e2e)\/.*\.spec\.ts/;

export default defineConfig({
  testDir: "./tests",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  workers: process.env.CI ? 2 : 4,
  reporter: [["list"], ["html", { open: "never" }]],
  use: {
    baseURL: environment.baseUrl,
    screenshot: "only-on-failure",
    video: "retain-on-failure",
    trace: "on-first-retry",
    actionTimeout: 10_000,
    navigationTimeout: 15_000,
  },
  timeout: 30_000,
  expect: { timeout: 5_000 },
  projects: [
    {
      name: "chromium",
      testIgnore: mobileUiAndE2E,
      use: { ...devices["Desktop Chrome"] },
    },
    {
      name: "mobile-chromium",
      testMatch: mobileUiAndE2E,
      use: { ...devices["Pixel 7"] },
    },
  ],
  outputDir: "./test-results/",
});
