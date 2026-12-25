import { defineConfig, devices } from "@playwright/test";

// Test trình duyệt chạy trên bản build thật của frontend + API giả (e2e/mock-api.mjs).
export default defineConfig({
  testDir: "./e2e",
  testMatch: "*.spec.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [["list"]],
  use: { baseURL: "http://localhost:3000", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: [
    { command: "node e2e/mock-api.mjs", port: 4000, reuseExistingServer: true },
    { command: "node_modules/.bin/next start -p 3000", port: 3000, reuseExistingServer: !process.env.CI },
  ],
});
