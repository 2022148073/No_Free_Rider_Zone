"use client";

// S7 / Team agreement editor. Set tasks, points (total 100) and assignees, then send the signature request (S10). Owner: D

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CancelNotice } from "@/components/project/CancelNotice";
import { Breadcrumb, ProjectGate } from "@/components/project/ProjectGate";
import { TaskEditDialog } from "@/components/task/TaskEditDialog";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, card, cn } from "@/components/ui/styles";
import {
  actions,
  agreementChecks,
  agreementReady,
  blankTask,
  dueLabel,
  memberName,
  newTaskId,
  pointsByMember,
  routes,
  totalPoints,
  useNow,
  type Project,
  type Task,
  perform,
} from "@/lib/app";

export function S07AgreementEditor() {
  return <ProjectGate allowed={["agreement"]}>{(p) => <Editor project={p} />}</ProjectGate>;
}

function Editor({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [editing, setEditing] = useState<Task | null>(null);
  const [confirm, setConfirm] = useState(false);
  const total = totalPoints(p.tasks);
  const loads = pointsByMember(p);
  const checks = agreementChecks(p);
  const ready = agreementReady(p);

  const patch = (t: Task, change: Partial<Task>) => actions.saveTask(p.id, { ...t, ...change });

  return (
    <section aria-labelledby="editor-title">
      <Breadcrumb project={p} />
      <CancelNotice project={p} />
      <div className="mb-[22px] flex flex-wrap items-center justify-between gap-5">
        <h2 id="editor-title" className="text-[28px] font-bold tracking-tight max-[1100px]:text-2xl">
          Team agreement editor
        </h2>
        <div className="flex flex-wrap gap-2.5 max-[480px]:w-full">
          <button type="button" className={btn.secondary} onClick={() => setEditing(blankTask(newTaskId(), p))}>
            ＋ Add task
          </button>
          <Link href={routes.draftSetup(p.id)} className={btn.primary}>
            <Icon name="sparkle" className="size-4" /> Draft with AI
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-[minmax(0,2fr)_minmax(275px,1fr)] items-start gap-5 max-[1100px]:grid-cols-[minmax(0,1.75fr)_minmax(245px,1fr)] max-[760px]:grid-cols-1">
        <div className="grid min-w-0 gap-3" aria-label="Project tasks">
          {p.tasks.length === 0 && (
            <div className={cn(card, "p-6 text-sm text-ink-muted")}>
              No tasks yet. Add a task, or let <strong className="text-ink">Draft with AI</strong> suggest a split from your assignment brief.
            </div>
          )}
          {p.tasks.map((t) => (
            <article key={t.id} className={cn(card, "px-[18px] py-4")}>
              <div className="mb-2 grid grid-cols-[minmax(0,1fr)_134px_96px] items-center gap-3 max-[900px]:grid-cols-2">
                <h3 className="break-words text-[17px] font-semibold max-[900px]:col-span-2">{t.title}</h3>
                <select
                  aria-label={`Assignee for ${t.title}`}
                  value={t.assignee ?? ""}
                  onChange={(e) => patch(t, { assignee: e.target.value || null })}
                  className="w-full min-w-0 rounded-md border border-line bg-subcard px-2 py-1.5 text-xs"
                >
                  <option value="">Unassigned</option>
                  {p.members.map((m) => (
                    <option key={m.wallet} value={m.wallet}>
                      {m.name}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 whitespace-nowrap rounded-[7px] bg-brand-soft px-2 text-xs text-brand-ink">
                  <input
                    key={`${t.id}-${t.points}`}
                    aria-label={`Points for ${t.title}`}
                    type="number"
                    min={1}
                    max={100}
                    step={1}
                    defaultValue={t.points}
                    onBlur={(e) => {
                      const v = Math.max(1, Math.min(100, Math.round(Number(e.target.value) || 1)));
                      if (v !== t.points) patch(t, { points: v });
                      else e.target.value = String(v);
                    }}
                    className="w-10 bg-transparent py-1.5 text-right outline-none [appearance:textfield]"
                  />
                  points
                </label>
              </div>
              <p className="mb-1.5 text-[13px] leading-relaxed text-ink-muted">
                <strong className="font-medium text-ink-soft">Description:</strong> {t.description}
              </p>
              <p className="mb-1.5 text-[13px] leading-relaxed text-ink-muted">
                <strong className="font-medium text-ink-soft">Completion criteria:</strong> {t.criteria.join("; ")}
              </p>
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-1.5 text-xs text-ink-dim">
                  Due date: <span>{dueLabel(t.due, now)}</span>
                  <span>·</span>
                  <input
                    type="date"
                    aria-label={`Due date for ${t.title}`}
                    value={t.due}
                    onChange={(e) => e.target.value && patch(t, { due: e.target.value })}
                    className="w-32 bg-transparent px-1 py-0.5 text-[11px] text-ink-dim [color-scheme:dark]"
                  />
                </div>
                <button type="button" className={btn.ghost} onClick={() => setEditing(t)}>
                  Edit task
                </button>
              </div>
            </article>
          ))}
        </div>

        <aside className={cn(card, "flex flex-col rounded-[14px] p-6")}>
          <h3 className="mb-3.5 text-[21px] font-bold tracking-tight">
            Points total <span data-testid="points-total">{total}</span>/100
          </h3>
          <div role="progressbar" aria-label="Total points" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(total, 100)} className="h-[7px] overflow-hidden rounded-lg bg-track">
            <div className={cn("h-full rounded-lg transition-[width]", total > 100 ? "bg-warning" : "bg-brand")} style={{ width: `${Math.min(total, 100)}%` }} />
          </div>

          <section className="mt-[22px]">
            <h4 className="mb-3.5 text-[13px] font-semibold">Assigned points</h4>
            {p.members.map((m) => (
              <div key={m.wallet} className="my-3 grid grid-cols-[70px_minmax(0,1fr)_28px] items-center gap-2 text-xs text-ink-soft">
                <span className="truncate">{m.name}</span>
                <div className="h-1.5 overflow-hidden rounded-lg bg-track">
                  <div className="h-full bg-brand-light" style={{ width: `${Math.min(loads[m.wallet], 100)}%` }} />
                </div>
                <span className="text-right tabular-nums">{loads[m.wallet]}</span>
              </div>
            ))}
          </section>

          <section className="mt-[22px]">
            <p className="mb-2 text-[10px] uppercase tracking-wider text-ink-dim">{ready ? "Validation · ready" : "Validation · action required"}</p>
            {checks.map((c) => (
              <p key={c.label} className={cn("my-1.5 text-xs", c.ok ? "text-success-ink" : "text-warning-ink")}>
                {c.ok ? "✓" : "⚠"} {c.label}
              </p>
            ))}
          </section>

          {p.changeRequests.length > 0 && (
            <section className="mt-[22px]">
              <h4 className="mb-3 text-[13px] font-semibold">Change requests</h4>
              {p.changeRequests.map((r) => (
                <p key={r.at} className="my-1 text-xs leading-relaxed text-ink-muted">
                  {memberName(p, r.author)}: “{r.note}”
                </p>
              ))}
            </section>
          )}

          <button type="button" className={cn(btn.primary, "mt-6 h-[42px] w-full")} disabled={!ready} onClick={() => setConfirm(true)}>
            Send signature request
          </button>
        </aside>
      </div>

      {editing && (
        <TaskEditDialog
          key={editing.id}
          project={p}
          task={editing}
          heading={p.tasks.some((t) => t.id === editing.id) ? "Edit task" : "Add task"}
          onClose={() => setEditing(null)}
          onSave={(t) => {
            actions.saveTask(p.id, t);
            setEditing(null);
          }}
          onDelete={
            p.tasks.some((t) => t.id === editing.id)
              ? () => {
                  actions.deleteTask(p.id, editing.id);
                  setEditing(null);
                }
              : undefined
          }
        />
      )}

      <Dialog open={confirm} onClose={() => setConfirm(false)} labelledBy="send-title" className="w-[min(440px,calc(100%-32px))]">
        <DialogTitle id="send-title">Send signature request</DialogTitle>
        <p className="text-sm leading-relaxed text-ink-muted">All members will be asked to review the assigned tasks, points, and completion criteria. Editing is locked while signatures are collected.</p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={() => setConfirm(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.primary}
            onClick={async () => {
              if (await perform.sendForSignature(p.id)) router.push(routes.signing(p.id));
            }}
          >
            Send request
          </button>
        </div>
      </Dialog>
    </section>
  );
}
