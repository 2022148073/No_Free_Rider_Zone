// S2~S16 공통 레이아웃 (사이드바 + 상단 바). ★ 공유 (C·D 합의 후 변경)
import { Suspense } from "react";

import { AppShell } from "@/components/shell/AppShell";

// 목업 단계라 각 page.tsx에서 `export const instant = false`로 instant navigation 검사를 끈다 (frontend/CLAUDE.md).
// 레이아웃에만 두면 하위 page 검사는 꺼지지 않는다.

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {/* 동적 라우트의 useParams가 prerender를 막지 않게 Suspense로 감싼다 (Cache Components) */}
      <Suspense fallback={<p className="mt-12 text-center text-ink-muted">Loading…</p>}>{children}</Suspense>
    </AppShell>
  );
}
