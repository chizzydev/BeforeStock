import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "live.browser.ts",
  workers: 1,
  timeout: 480000,
  use: {
    baseURL:
      "http://127.0.0.1:" + (process.env.BEFORESTOCK_LIVE_PORT ?? "4201"),
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1366, height: 768 },
    headless: true,
    actionTimeout: 35000,
  },
  reporter: "list",
});
