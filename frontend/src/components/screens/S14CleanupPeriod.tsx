"use client";

// S14 / Cleanup period. After the deadline, take over others' unfinished tasks. Settle → S15. Owner: D

import { useRouter } from "next/navigation";
import { useState } from "react";

import { Breadcrumb, memberIndex, ProjectGate } from "@/components/project/ProjectGate";
import { AgreementLink, TeamStrip } from "@/components/project/TeamStrip";
import { TaskBoard } from "@/components/task/TaskBoard";
import { Avatar, DemoBar, ProjectStatusPill, TaskStatusPill } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, cn } from "@/components/ui/styles";
import { canTakeOver, countdown, memberName, ME, notify, routes, taskValues, usdc, useNow, type Project, type Task, perform, displayStatus } from "@/lib/app";

export function S14CleanupPeriod() {
  return <ProjectGate allowed={["cleanup"]}>{(p) => <Cleanup project={p} />}</ProjectGate>;
}

function Cleanup({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [detailId, setDetailId] = useState<string | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [settleOpen, setSettleOpen] = useState(false);
  const values = taskValues(p);
  const detail = p.tasks.find((t) => t.id === detailId && canTakeOver(p, t, ME.wallet)) ?? null;
  const confirming = p.tasks.find((t) => t.id === confirmId && canTakeOver(p, t, ME.wallet)) ?? null;
  const open = p.tasks.filter((t) => t.status !== "done");
  const takeable = p.tasks.filter((t) => canTakeOver(p, t, ME.wallet)).length;

  const takeOver = async (t: Task) => {
    setConfirmId(null);
    setDetailId(null);
    if (!(await perform.takeOver(p.id, t.id))) return;
    notify(`You took over ${t.title}. Submit it before the cleanup period ends.`);
  };

  return (
    <section aria-labelledby="project-title">
      <Breadcrumb project={p} />
      <div className="mb-[22px] flex flex-wrap items-center justify-between gap-[18px]">
        <h2 id="project-title" className="text-[28px] font-bold tracking-tight max-[680px]:text-[23px]">
          {p.name}
        </h2>
        <div className="flex shrink-0 items-center gap-2">
          <ProjectStatusPill status={displayStatus(p)} />
          <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-subcard px-2.5 py-1.5 text-xs font-medium text-ink-soft">
            <Icon name="clock" className="size-3.5" />
            {countdown(p.cleanupEndsAt ?? now, now)}
          </span>
        </div>
      </div>

      <div className="mb-5 flex flex-wrap items-center gap-3 rounded-xl border border-warning-soft bg-warning-soft/40 px-5 py-4 text-[13px] text-warning-ink">
        <Icon name="info" />
        <span>
          <strong className="font-semibold">Cleanup period.</strong> The work deadline has passed. {takeable} unfinished task{takeable === 1 ? "" : "s"} can be taken over — whoever completes it receives its value.
        </span>
      </div>

      <TeamStrip project={p} />
      <TaskBoard project={p} onTakeOver={(t) => setDetailId(t.id)} />

      {/* <div>, not <p>: AgreementLink renders a <dialog>, which cannot go inside <p> */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-dim">
        <Icon name="info" className="size-3.5" />
        <span>Unfinished work at settlement is split among teammates who completed all of their own tasks.</span>
        <span className="ml-auto">
          <AgreementLink project={p} />
        </span>
      </div>

      <div className="mt-5">
        <DemoBar note="Settlement normally runs when the cleanup period ends.">
          <button type="button" className={btn.primary} onClick={() => setSettleOpen(true)}>
            End cleanup &amp; settle
          </button>
        </DemoBar>
      </div>

      {detail && (
        <Dialog open onClose={() => setDetailId(null)} labelledBy="takeover-detail-title" className="w-[min(650px,calc(100%-32px))] px-7 py-[26px]">
          <DialogTitle id="takeover-detail-title" onClose={() => setDetailId(null)}>
            Task detail
          </DialogTitle>
          <div className="mb-3 mt-2 flex items-center justify-between gap-3">
            <h3 className="text-[25px] font-bold leading-snug">{detail.title}</h3>
            <TaskStatusPill status={detail.status} />
          </div>
          <p className="mb-6 text-sm leading-relaxed text-ink-muted">{detail.description}</p>
          <strong className="text-sm font-semibold">Completion criteria</strong>
          <ul className="mb-7 mt-2.5 grid gap-2 text-[13px] text-ink-soft">
            {detail.criteria.map((c) => (
              <li key={c}>□ {c}</li>
            ))}
          </ul>
          <div className="flex justify-end border-t border-line pt-[18px]">
            <button type="button" className={btn.primary} onClick={() => setConfirmId(detail.id)}>
              Take over
            </button>
          </div>
        </Dialog>
      )}

      {confirming && (
        <Dialog open onClose={() => setConfirmId(null)} labelledBy="takeover-title" className="w-[min(900px,calc(100%-32px))] px-7 py-[26px]">
          <DialogTitle id="takeover-title" onClose={() => setConfirmId(null)}>
            Unfinished tasks
          </DialogTitle>
          <p className="mb-6 text-[13px] leading-relaxed text-ink-muted">Review the task details before taking over.</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[630px] text-left">
              <thead>
                <tr className="border-b border-line text-[11px] text-ink-muted">
                  <th className="pb-3 pr-3 font-medium">Task</th>
                  <th className="pb-3 pr-3 font-medium">Original assignee</th>
                  <th className="pb-3 pr-3 font-medium">Points</th>
                  <th className="pb-3 pr-3 font-medium">Expected reward</th>
                  <th className="pb-3 text-right font-medium">
                    <span className="sr-only">Action</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr className="text-[13px]">
                  <td className="py-5 pr-3 font-semibold">{confirming.title}</td>
                  <td className="py-5 pr-3">
                    <span className="flex items-center gap-2 whitespace-nowrap">
                      <Avatar size="sm" name={memberName(p, confirming.assignee)} index={memberIndex(p, confirming.assignee)} />
                      {memberName(p, confirming.assignee)}
                    </span>
                  </td>
                  <td className="py-5 pr-3">{confirming.points}</td>
                  <td className="whitespace-nowrap py-5 pr-3 font-bold text-brand-ink">+{usdc(values[confirming.id] ?? 0)}</td>
                  <td className="py-5 text-right">
                    <button type="button" className={btn.primary} onClick={() => takeOver(confirming)}>
                      Confirm take over
                    </button>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="mt-0 border-t border-line pt-4 text-xs leading-relaxed text-ink-muted">The task will be assigned to you. The expected reward is confirmed only after the work is approved.</p>
        </Dialog>
      )}

      <Dialog open={settleOpen} onClose={() => setSettleOpen(false)} labelledBy="settle-title" className="w-[min(480px,calc(100%-32px))]">
        <DialogTitle id="settle-title">End cleanup and settle?</DialogTitle>
        <p className="text-sm leading-relaxed text-ink-muted">
          Final payouts are calculated from approved work.
          {open.length > 0 && ` ${open.length} task${open.length === 1 ? " is" : "s are"} still unfinished — ${open.length === 1 ? "its" : "their"} value will be split among teammates who completed all their own tasks.`}
        </p>
        <ul className={cn("mt-3 grid gap-1 text-xs text-ink-muted", !open.length && "hidden")}>
          {open.map((t) => (
            <li key={t.id}>
              · {t.title} ({memberName(p, t.assignee)}, {usdc(values[t.id] ?? 0)})
            </li>
          ))}
        </ul>
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={() => setSettleOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.primary}
            onClick={async () => {
              if (await perform.finalizeSettlement(p.id)) router.push(routes.settlement(p.id));
            }}
          >
            Settle project
          </button>
        </div>
      </Dialog>
    </section>
  );
}
