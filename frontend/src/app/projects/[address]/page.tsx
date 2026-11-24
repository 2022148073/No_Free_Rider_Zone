"use client";

// 프로젝트 상세: 멤버·보증금 현황, 참여 / 멤버 확정 / 시작 / 정산 / 정산금 수령. 소유자: C
// 태스크 보드는 ./tasks (D)
import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { ProjectStatusBadge } from "@/components/project/ProjectStatusBadge";
import { errorMessage, formatTime, lamportsToSol, shortAddress, useNfrz, type ProjectView } from "@/lib/solana";

export default function ProjectDetailPage() {
  const { address } = useParams<{ address: string }>();
  const { api } = useNfrz();
  const [project, setProject] = useState<ProjectView | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.getProject(address).then(setProject, (e) => setError(errorMessage(e)));
  }, [address, api]);

  if (error) return <p className="mt-12 text-danger">{error}</p>;
  if (project === undefined) return <p className="mt-12 text-ink-muted">불러오는 중…</p>;
  if (project === null) return <p className="mt-12 text-ink-muted">프로젝트를 찾을 수 없습니다.</p>;

  return (
    <section className="mt-12">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold">{project.name}</h1>
        <ProjectStatusBadge status={project.status} />
      </div>
      <p className="mt-2 text-sm text-ink-muted">
        1인 보증금 {lamportsToSol(project.depositLamports)} SOL · 마감 {formatTime(project.deadline)}
      </p>

      <h2 className="mt-8 font-semibold">멤버</h2>
      <ul className="mt-3 grid gap-2">
        {project.members.map((m) => (
          <li key={m.wallet} className="flex justify-between rounded-lg border border-line bg-surface px-4 py-3 text-sm">
            <span className="font-mono">
              {shortAddress(m.wallet)} {m.wallet === project.leader && "(팀장)"}
            </span>
            <span className="text-ink-muted">
              태스크 {m.approvedCount}/{m.taskCount} · 환급 {lamportsToSol(m.refunded)} / {lamportsToSol(m.deposited)} SOL
            </span>
          </li>
        ))}
      </ul>

      {/* TODO(C): 상태·역할별 액션 버튼 (join / lockMembers / startProject / settleProject / claimSettlement) */}

      <Link href={`/projects/${project.address}/tasks`} className="mt-8 inline-block rounded-lg bg-brand px-5 py-3 font-medium text-on-brand">
        태스크 보드
      </Link>
    </section>
  );
}
