// 단위 테스트 (목업 규칙·상태 전이). e2e(Playwright)는 e2e/ 에 따로 있다.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    environment: "node",
  },
});
