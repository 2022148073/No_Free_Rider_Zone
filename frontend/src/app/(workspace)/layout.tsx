// Shared layout for S2–S16 (sidebar + top bar). ★ Shared (change only after C and D agree)
import { Suspense } from "react";

import { AppShell } from "@/components/shell/AppShell";

// Each page.tsx sets `export const instant = false` to skip the instant navigation check (frontend/CLAUDE.md).
// Setting it only on the layout does not turn the check off for child pages.

export default function WorkspaceLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell>
      {/* Wrapped in Suspense so useParams in dynamic routes does not block prerendering (Cache Components) */}
      <Suspense fallback={<p className="mt-12 text-center text-ink-muted">Loading…</p>}>{children}</Suspense>
    </AppShell>
  );
}
