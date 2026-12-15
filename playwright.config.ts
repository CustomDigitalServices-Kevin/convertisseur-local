import { defineConfig } from "@playwright/test";

const preview = new URL("http://127.0.0.1:44173");

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: true,
  retries: process.env["CI"] === undefined ? 0 : 1,
  use: {
    baseURL: preview.origin,
    trace: "retain-on-failure",
  },
  webServer: {
    command: `node scripts/preview-e2e.mjs ${preview.origin}`,
    url: preview.origin,
    stdout: "pipe",
    reuseExistingServer: process.env["CI"] === undefined,
  },
});
