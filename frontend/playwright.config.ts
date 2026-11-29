// e2e: clicks through the S1 → S16 screens in guest mode in a real browser (no real wallet or chain).
// Run: pnpm test:e2e  (first time: `pnpm exec playwright install chromium`)
// Against an already running server: E2E_BASE_URL=http://localhost:3000 pnpm test:e2e e2e/wallet-connect.spec.ts
import { defineConfig, devices } from "@playwright/test";

const PORT = 3100;
const EXTERNAL = process.env.E2E_BASE_URL;

export default defineConfig({
  testDir: "e2e",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  reporter: [["list"]],
  use: {
    baseURL: EXTERNAL ?? `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], viewport: { width: 1440, height: 900 } } }],
  webServer: EXTERNAL
    ? undefined
    : {
        command: `pnpm build && pnpm start --port ${PORT}`,
        url: `http://localhost:${PORT}`,
        reuseExistingServer: !process.env.CI,
        timeout: 400_000,
      },
});
