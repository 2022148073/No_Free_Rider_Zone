// 아바타·상태 배지·토스트. 소유자: C (색 토큰은 D)
"use client";

import { isServiceSession, statusLabel, useToast, type ProjectStatus, type TaskStatus } from "@/lib/app";

import { cn } from "./styles";

const AVATAR_COLORS = [
  "bg-brand-soft text-brand-ink",
  "bg-info-soft text-info-ink",
  "bg-success-soft text-success-ink",
  "bg-warning-soft text-warning-ink",
  "bg-danger-soft text-danger-ink",
  "bg-subcard text-ink-soft",
];

/** index = 프로젝트 멤버 순서 (같은 사람은 같은 색) */
export function Avatar({ name, index, size = "md" }: { name: string; index: number; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid shrink-0 place-items-center rounded-full font-semibold",
        size === "sm" ? "size-6 text-[10px]" : "size-[30px] text-xs",
        AVATAR_COLORS[Math.max(index, 0) % AVATAR_COLORS.length],
      )}
    >
      {name[0]}
    </span>
  );
}

const PROJECT_TONE: Record<ProjectStatus, string> = {
  recruiting: "bg-info-soft text-info-ink",
  agreement: "bg-brand-soft text-brand-ink",
  signing: "bg-brand-soft text-brand-ink",
  active: "bg-brand-soft text-brand-ink",
  cleanup: "bg-warning-soft text-warning-ink",
  settled: "bg-success-soft text-success-ink",
  cancelled: "bg-warning-soft text-warning-ink",
};

export function ProjectStatusPill({ status }: { status: ProjectStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium", PROJECT_TONE[status])}>
      <span className="size-1.5 rounded-full bg-current" />
      {statusLabel(status)}
    </span>
  );
}

export const TASK_LABEL: Record<TaskStatus, string> = { ready: "Ready", progress: "In progress", review: "Review", done: "Done" };

const TASK_TONE: Record<TaskStatus, string> = {
  ready: "bg-subcard text-ink-soft",
  progress: "bg-brand-soft text-brand-ink",
  review: "bg-warning-soft text-warning-ink",
  done: "bg-success-soft text-success-ink",
};

export function TaskStatusPill({ status }: { status: TaskStatus }) {
  return (
    <span className={cn("inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium", TASK_TONE[status])}>
      <span className="size-1.5 rounded-full bg-current" />
      {TASK_LABEL[status]}
    </span>
  );
}

export function Chip({ children, tone = "default" }: { children: React.ReactNode; tone?: "default" | "money" | "warn" }) {
  return (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-md px-2 py-1 text-[11px]",
        tone === "money" && "bg-brand-soft text-brand-ink",
        tone === "warn" && "bg-warning-soft text-warning-ink",
        tone === "default" && "bg-subcard text-ink-soft",
      )}
    >
      {children}
    </span>
  );
}

/** 화면 하단 알림 (notify()로 띄운다) */
export function Toaster() {
  const message = useToast();
  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed bottom-6 left-1/2 z-[100] w-max max-w-[calc(100%-32px)] -translate-x-1/2 rounded-[9px] border border-line-strong bg-toast px-4 py-3 text-[13px] text-ink shadow-2xl"
    >
      {message}
    </div>
  );
}

/** 데모 시뮬레이션 버튼 묶음 (실제 서비스에는 없음을 표시) */
export function DemoBar({ children, note }: { children: React.ReactNode; note?: string }) {
  // 서비스 모드(실제 지갑 + 온체인)에서는 가상 동작(Simulate …)을 쓸 수 없다
  if (isServiceSession()) return null;
  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed border-line-strong px-3 py-2.5 text-xs text-ink-dim">
      <span className="rounded bg-subcard px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">Demo</span>
      {note && <span>{note}</span>}
      <div className="ml-auto flex flex-wrap gap-2">{children}</div>
    </div>
  );
}
