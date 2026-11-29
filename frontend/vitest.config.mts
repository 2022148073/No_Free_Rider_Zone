// Unit tests (rules, state transitions, server, AI). e2e (Playwright) lives in e2e/.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
