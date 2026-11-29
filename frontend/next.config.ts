import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    // @anchor-lang/core 브라우저 빌드가 Node 전용 코드에서 fs를 참조한다 → 브라우저에서만 빈 모듈로 대체
    resolveAlias: {
      fs: { browser: "./src/lib/shims/empty.ts" },
    },
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
