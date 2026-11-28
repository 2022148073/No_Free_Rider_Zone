// S2~S16 공통 레이아웃 (사이드바 + 상단 바). ★ 공유 (C·D 합의 후 변경)
import { Suspense } from "react";

import { AppShell } from "@/components/shell/AppShell";

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {/* 동적 라우트의 useParams가 prerender를 막지 않게 Suspense로 감싼다 (Cache Components) */}
      <Suspense fallback={<p className="mt-12 text-center text-ink-muted">Loading…</p>}>{children}</Suspense>
    </AppShell>
  );
}
