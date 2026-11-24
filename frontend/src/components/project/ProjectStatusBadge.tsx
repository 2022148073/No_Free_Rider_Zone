// 프로젝트 상태 배지. 소유자: D
import type { ProjectStatus } from "@/lib/solana";

const LABEL: Record<ProjectStatus, string> = {
  Recruiting: "모집 중",
  Planning: "배분 중",
  Active: "진행 중",
  Settled: "정산 완료",
};

export function ProjectStatusBadge({ status }: { status: ProjectStatus }) {
  return <span className="rounded-full border border-line px-2.5 py-0.5 text-xs text-ink">{LABEL[status]}</span>;
}
