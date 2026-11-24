"use client";

// 태스크 보드: Planning에서 태스크 배분, Active에서 제출·검토. 소유자: D
// TODO(D):
//   - Planning + 팀장: 멤버별 태스크 생성 폼, 멤버별 개수 균등 여부 표시 (불균등이면 start 불가)
//   - Active: 상태별 컬럼(Todo / InReview / Approved), 내 태스크 제출(링크), 검토자에게 승인·반려 버튼
//     검토 권한: 담당자가 팀장이 아니면 팀장, 담당자가 팀장이면 팀장 외 멤버
//   - 승인 시 환급액 연출
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";

import { errorMessage, shortAddress, useNfrz, type TaskView } from "@/lib/solana";

export default function TaskBoardPage() {
  const { address } = useParams<{ address: string }>();
  const { api } = useNfrz();
  const [tasks, setTasks] = useState<TaskView[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.listTasks(address).then(setTasks, (e) => setError(errorMessage(e)));
  }, [address, api]);

  if (error) return <p className="mt-12 text-danger">{error}</p>;
  if (!tasks) return <p className="mt-12 text-ink-muted">불러오는 중…</p>;

  return (
    <section className="mt-12">
      <h1 className="text-2xl font-bold">태스크 보드</h1>
      <ul className="mt-6 grid gap-2">
        {tasks.map((t) => (
          <li key={t.address} className="flex justify-between rounded-lg border border-line bg-surface px-4 py-3 text-sm">
            <span>
              #{t.index} {t.title}
            </span>
            <span className="text-ink-muted">
              {shortAddress(t.assignee)} · {t.status}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
