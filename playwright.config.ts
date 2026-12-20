import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "./tests",
  testMatch: "**/*.browser.ts",
  testIgnore: "**/live.browser.ts",
  workers: 1,
  timeout: 60_000,
  use: {
    baseURL: "http://127.0.0.1:4199",
    channel: process.platform === "win32" ? "msedge" : undefined,
    viewport: { width: 1366, height: 768 },
    headless: true,
  },
  webServer: {
    command: "node src/server.ts",
    url: "http://127.0.0.1:4199/api/sample",
    env: { PORT: "4199", BEFORESTOCK_DB: "data/browser-test.sqlite" },
    reuseExistingServer: false,
    timeout: 30_000,
  },
  reporter: "list",
});
