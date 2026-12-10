import { defineConfig } from "@playwright/test";

// Nghiệm thu Lab chỉ đọc: không dùng globalSetup/globalTeardown (seed DB).
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: "lab-price-lookup-visual.spec.ts",
  timeout: 120_000,
  use: {
    baseURL: process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000",
    channel: "chrome",
  },
});
