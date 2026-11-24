"use client";

// 내 프로젝트 목록. 소유자: C
import Link from "next/link";
import { useEffect, useState } from "react";

import { ProjectStatusBadge } from "@/components/project/ProjectStatusBadge";
import { errorMessage, lamportsToSol, useNfrz, type ProjectView } from "@/lib/solana";

export default function ProjectsPage() {
  const { wallet, api } = useNfrz();
  const [projects, setProjects] = useState<ProjectView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!wallet) return;
    api.listMyProjects(wallet).then(setProjects, (e) => setError(errorMessage(e)));
  }, [wallet, api]);

  if (!wallet) return <p className="mt-12 text-ink-muted">지갑을 연결하면 참여 중인 프로젝트가 보입니다.</p>;
  if (error) return <p className="mt-12 text-danger">{error}</p>;
  if (!projects) return <p className="mt-12 text-ink-muted">불러오는 중…</p>;

  return (
    <section className="mt-12">
      <h1 className="text-2xl font-bold">내 프로젝트</h1>
      <ul className="mt-6 grid gap-3">
        {projects.map((p) => (
          <li key={p.address}>
            <Link href={`/projects/${p.address}`} className="flex items-center justify-between rounded-xl border border-line bg-surface p-5">
              <span className="font-medium">{p.name}</span>
              <span className="flex items-center gap-3 text-sm text-ink-muted">
                {p.members.length}명 · 보증금 {lamportsToSol(p.depositLamports)} SOL
                <ProjectStatusBadge status={p.status} />
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {/* TODO(C): 빈 목록 안내, 새 프로젝트 버튼 */}
    </section>
  );
}
