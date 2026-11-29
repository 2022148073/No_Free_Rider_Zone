"use client";

// Team progress + agreement view at the top of S11 and S14. Owner: D

import { useState } from "react";

import { Avatar } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, card, cn } from "@/components/ui/styles";
import { memberName, memberProgress, ME, poolUnits, teamCompletion, usdc, type Project } from "@/lib/app";

export function TeamStrip({ project }: { project: Project }) {
  const team = teamCompletion(project);
  return (
    <section className={cn(card, "mb-6 px-5 py-4")} aria-label="Team progress">
      <div className="mb-2.5 flex items-center justify-between gap-2.5 text-[13px] text-ink-muted">
        <strong className="text-sm font-semibold text-ink">Team progress</strong>
        <span>
          <b className="font-semibold text-brand-ink">{Math.round(team * 100)}%</b> of points approved
        </span>
      </div>
      <Bar value={team} />
      <div className="mt-4 grid grid-cols-4 gap-0 border-t border-line pt-4 max-[1000px]:grid-cols-2 max-[1000px]:gap-3.5">
        {project.members.map((m, i) => {
          const pr = memberProgress(project, m.wallet);
          return (
            <div key={m.wallet} className="min-w-0 border-r border-line px-4 first:pl-0 last:border-0 last:pr-0 max-[1000px]:border-0 max-[1000px]:px-0">
              <div className="mb-2.5 flex items-center gap-2">
                <Avatar name={m.name} index={i} />
                <span className="truncate text-[13px] font-semibold">
                  {m.name} {m.wallet === ME.wallet && <span className="text-[11px] font-medium text-brand-light">· You</span>}
                </span>
              </div>
              <div className="mb-1.5 flex justify-between gap-1.5 text-[11px] text-ink-muted">
                <span>
                  <b className="font-medium text-ink-soft">{pr.donePoints}</b> / {pr.points} pts
                </span>
                <span>{Math.round(pr.completion * 100)}%</span>
              </div>
              <Bar value={pr.completion} thin />
              <div className="mt-2 flex items-center justify-between gap-1.5 text-[11px] text-ink-muted">
                <span>Confirmed refund</span>
                <strong className="whitespace-nowrap text-[13px] font-semibold text-ink">{usdc(pr.confirmed)}</strong>
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function Bar({ value, thin }: { value: number; thin?: boolean }) {
  return (
    <div className={cn("overflow-hidden rounded-full bg-track", thin ? "h-1" : "h-1.5")}>
      <div className="h-full rounded-full bg-brand transition-[width]" style={{ width: `${Math.round(value * 100)}%` }} />
    </div>
  );
}

/** "View agreement →" link + signed agreement summary */
export function AgreementLink({ project }: { project: Project }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={btn.ghost} onClick={() => setOpen(true)}>
        View agreement →
      </button>
      <Dialog open={open} onClose={() => setOpen(false)} labelledBy="agreement-summary-title">
        <DialogTitle id="agreement-summary-title" onClose={() => setOpen(false)}>
          Signed team agreement
        </DialogTitle>
        <p className="mb-4 text-sm text-ink-muted">
          100 points · {usdc(project.depositUnits)} deposit per person · {usdc(poolUnits(project))} total pool
        </p>
        <ul className="grid gap-2 text-[13px] text-ink-soft">
          {project.tasks.map((t) => (
            <li key={t.id} className="flex justify-between gap-3 rounded-lg bg-panel px-3 py-2.5">
              <span>{t.title}</span>
              <span className="text-ink-muted">
                {memberName(project, t.originalAssignee ?? t.assignee)} · {t.points} pts
              </span>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-xs text-ink-muted">All {project.members.length} teammates signed this agreement.</p>
        <div className="mt-5 flex justify-end">
          <button type="button" className={btn.secondary} onClick={() => setOpen(false)}>
            Close
          </button>
        </div>
      </Dialog>
    </>
  );
}
