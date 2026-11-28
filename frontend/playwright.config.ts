// e2e: 목업 모드로 S1 → S16 화면 흐름을 실제 브라우저에서 클릭해 검증한다 (실제 지갑·체인 없음).
// 실행: pnpm test:e2e  (처음 1회 `pnpm exec playwright install chromium`)
// 이미 띄운 서버로 돌리려면: E2E_BASE_URL=http://localhost:3000 pnpm test:e2e e2e/wallet-connect.spec.ts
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
