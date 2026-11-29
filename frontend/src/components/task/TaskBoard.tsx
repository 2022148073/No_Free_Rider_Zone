"use client";

// Kanban board for S11 and S14 (Ready / In progress / Review / Done). Owner: D

import Link from "next/link";
import { useState } from "react";

import { memberIndex } from "@/components/project/ProjectGate";
import { Avatar, Chip } from "@/components/ui/Badges";
import { Icon } from "@/components/ui/Icon";
import { cn } from "@/components/ui/styles";
import {
  canTakeOver,
  dueLabel,
  memberName,
  ME,
  needsMyReview,
  routes,
  taskValues,
  totalPoints,
  usdc,
  useNow,
  type Project,
  type Task,
  type TaskStatus,
} from "@/lib/app";

const LANES: { status: TaskStatus; label: string; dot: string; empty: [string, string] }[] = [
  { status: "ready", label: "Ready", dot: "bg-ink-dim", empty: ["No tasks ready", "All assigned tasks have started."] },
  { status: "progress", label: "In progress", dot: "bg-brand-light", empty: ["No tasks in progress", "Started tasks will appear here."] },
  { status: "review", label: "Review", dot: "bg-warning", empty: ["No tasks awaiting review", "Submitted work will appear here."] },
  { status: "done", label: "Done", dot: "bg-success", empty: ["No completed tasks yet", "Approved work will appear here."] },
];

interface BoardProps {
  project: Project;
  /** When a takeover-eligible card is pressed (S14) */
  onTakeOver?: (task: Task) => void;
}

export function TaskBoard({ project, onTakeOver }: BoardProps) {
  const [reviewOnly, setReviewOnly] = useState(false);
  const reviewCount = project.tasks.filter((t) => needsMyReview(t, ME.wallet)).length;
  const visible = project.tasks.filter((t) => !reviewOnly || needsMyReview(t, ME.wallet));
  const values = taskValues(project);

  return (
    <section aria-label="Task board">
      <div className="mb-3.5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <h3 className="text-lg font-semibold">Task board</h3>
          <span className="text-xs text-ink-dim">
            {visible.length} task{visible.length === 1 ? "" : "s"}
          </span>
        </div>
        <button
          type="button"
          aria-pressed={reviewOnly}
          onClick={() => setReviewOnly((v) => !v)}
          className={cn(
            "inline-flex items-center gap-2 rounded-lg border border-brand-soft bg-brand-soft/60 px-3 py-2 text-xs font-semibold text-brand-ink",
            reviewOnly && "bg-brand-soft",
          )}
        >
          <Icon name="review" className="size-[15px]" />
          {reviewOnly ? "Show full board" : `${reviewCount} review request${reviewCount === 1 ? "" : "s"}`}
          <Icon name="arrow" className="size-[15px]" />
        </button>
      </div>

      <div className="overflow-x-auto pb-2">
        <div className="grid min-w-[882px] grid-cols-4 gap-3.5">
          {LANES.map((lane) => {
            const items = visible
              .filter((t) => t.status === lane.status)
              .sort((a, b) => Number(b.assignee === ME.wallet) - Number(a.assignee === ME.wallet));
            return (
              <section key={lane.status} aria-label={lane.label} className="flex min-h-[400px] min-w-0 flex-col gap-2.5 rounded-[10px] border border-line bg-panel p-3">
                <header className="mb-0.5 flex items-center gap-2 border-b border-line px-0.5 pb-3">
                  <span className={cn("size-2 rounded-full", lane.dot)} />
                  <h4 className="whitespace-nowrap text-sm font-semibold">{lane.label}</h4>
                  <span className="rounded bg-subcard px-1.5 py-0.5 text-[11px] text-ink-muted">{items.length}</span>
                  <span className="ml-auto whitespace-nowrap text-[11px] text-ink-dim">{totalPoints(items)} pts</span>
                </header>
                {items.length ? (
                  items.map((t) => <TaskCard key={t.id} project={project} task={t} value={values[t.id] ?? 0} onTakeOver={onTakeOver} />)
                ) : (
                  <div className="grid min-h-24 place-content-center gap-1.5 rounded-lg border border-dashed border-line-strong p-3 text-center text-[11px] leading-relaxed text-ink-dim">
                    <span className="mx-auto">
                      <Icon name={lane.status === "done" ? "check" : "task"} />
                    </span>
                    <strong className="text-xs font-medium text-ink-muted">{reviewOnly ? "No matching tasks" : lane.empty[0]}</strong>
                    <span>{reviewOnly ? "Try the full board." : lane.empty[1]}</span>
                  </div>
                )}
              </section>
            );
          })}
        </div>
      </div>
    </section>
  );
}

function TaskCard({ project, task, value, onTakeOver }: { project: Project; task: Task; value: number; onTakeOver?: (t: Task) => void }) {
  const now = useNow();
  const mine = task.assignee === ME.wallet;
  const takeover = !!onTakeOver && canTakeOver(project, task, ME.wallet);
  const review = needsMyReview(task, ME.wallet);
  const href = review ? routes.review(project.id, task.id) : routes.task(project.id, task.id);
  const action = takeover ? "Take over →" : review ? "Review task →" : mine && task.status !== "done" ? "Open task →" : "View task →";
  const foot = { done: "Approved", review: "Awaiting review", ready: "Ready to start", progress: "In progress" }[task.status];

  const body = (
    <>
      <div className="flex items-start gap-2">
        <span className="mt-0.5 text-ink-dim">
          <Icon name={task.status === "done" ? "check" : "task"} className="size-4" />
        </span>
        <h5 className="min-w-0 flex-1 text-sm font-semibold leading-snug">
          {task.title}
          {mine && <span className="ml-1 inline-block rounded bg-brand-soft px-1.5 py-0.5 align-middle text-[10px] font-medium text-brand-ink">My task</span>}
        </h5>
      </div>
      <p className="min-h-[35px] text-xs leading-relaxed text-ink-muted">{task.description}</p>
      <div className="flex flex-wrap gap-1.5">
        <Chip>{task.points} points</Chip>
        <Chip tone="money">{usdc(value)}</Chip>
        {task.originalAssignee && <Chip tone="warn">Taken over</Chip>}
      </div>
      <div className="flex min-w-0 items-center gap-2 text-xs text-ink-soft">
        <Avatar size="sm" name={memberName(project, task.assignee)} index={memberIndex(project, task.assignee)} />
        <span className="truncate">{memberName(project, task.assignee)}</span>
        <span className="ml-auto flex items-center gap-1 whitespace-nowrap text-[11px] text-ink-muted">
          <Icon name="clock" className="size-3" />
          {task.status === "done" ? "Approved" : dueLabel(task.due, now)}
        </span>
      </div>
      <div className="flex items-center justify-between gap-1 border-t border-line pt-2.5 text-[11px] text-ink-muted">
        <span>{task.status === "progress" && task.feedback ? "Changes requested" : foot}</span>
        <span className="font-semibold text-brand-ink">{action}</span>
      </div>
    </>
  );

  const cls = cn(
    "flex flex-col gap-3 rounded-[10px] border bg-card p-3.5 text-left transition hover:border-brand-soft hover:bg-subcard",
    mine ? "border-brand-soft" : "border-line",
  );

  if (takeover) {
    return (
      <button type="button" className={cls} onClick={() => onTakeOver?.(task)} aria-label={`Open ${task.title}`}>
        {body}
      </button>
    );
  }
  return (
    <Link href={href} className={cls} aria-label={`Open ${task.title}`}>
      {body}
    </Link>
  );
}
