import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:4184";

export default defineConfig({
  testDir: "./tests",
  outputDir: "./test-results",
  workers: 1,
  use: {
    browserName: "chromium",
    baseURL,
    locale: "en-US",
    viewport: { width: 1280, height: 800 },
  },
  webServer: {
    command:
      "pnpm build && pnpm exec vite preview --host 127.0.0.1 --port 4184 --strictPort",
    url: baseURL,
    reuseExistingServer: false,
  },
});
