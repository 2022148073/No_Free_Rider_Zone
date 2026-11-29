"use client";

// S11 / Project dashboard. Kanban board → card opens S12 (detail and submission) or S13 (review). After the deadline, S14. Owner: D

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Breadcrumb, ProjectGate } from "@/components/project/ProjectGate";
import { AgreementLink, TeamStrip } from "@/components/project/TeamStrip";
import { TaskBoard } from "@/components/task/TaskBoard";
import { DemoBar, ProjectStatusPill } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn } from "@/components/ui/styles";
import { allWorkDone, daysLeft, displayStatus, isServiceSession, ME, perform, routes, useNow, type Project } from "@/lib/app";

export function S11ProjectDashboard() {
  return <ProjectGate allowed={["active"]}>{(p) => <Dashboard project={p} />}</ProjectGate>;
}

function Dashboard({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [confirm, setConfirm] = useState(false);
  const myOpen = p.tasks.filter((t) => t.assignee === ME.wallet && t.status !== "done").length;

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
            {allWorkDone(p) ? "All tasks done" : daysLeft(p.deadline, now)}
          </span>
        </div>
      </div>

      {allWorkDone(p) && (
        <div role="status" className="mb-5 flex flex-wrap items-center gap-3 rounded-lg bg-success-soft px-4 py-3 text-[13px] text-success-ink">
          <span className="flex-1">
            <strong className="font-semibold">All work is done.</strong> Every task was approved and each deposit was refunded on approval.
            {isServiceSession() ? " Nothing is left in the pool — the project closes on-chain after the deadline." : ""}
          </span>
          <Link href={routes.report(p.id)} className={btn.primary}>
            View contribution report
          </Link>
        </div>
      )}
      <TeamStrip project={p} />
      <TaskBoard project={p} />

      {/* <div>, not <p>: AgreementLink renders a <dialog>, which cannot go inside <p> */}
      <div className="mt-2.5 flex flex-wrap items-center gap-2 text-[11px] text-ink-dim">
        <Icon name="info" className="size-3.5" />
        <span>Expected refunds assume all assigned work is approved. Confirmed points are recorded after review.</span>
        <span className="ml-auto">
          <AgreementLink project={p} />
        </span>
      </div>

      <div className="mt-5">
        <DemoBar note="Fast-forward to the deadline to open the cleanup period.">
          <button type="button" className={btn.secondary} onClick={() => setConfirm(true)}>
            Fast-forward to deadline
          </button>
        </DemoBar>
      </div>

      <Dialog open={confirm} onClose={() => setConfirm(false)} labelledBy="ff-title" className="w-[min(460px,calc(100%-32px))]">
        <DialogTitle id="ff-title">End the work period?</DialogTitle>
        <p className="text-sm leading-relaxed text-ink-muted">
          The project moves to a 2-day cleanup period. Unfinished tasks can then be taken over by any teammate.
          {myOpen > 0 && ` You still have ${myOpen} unfinished task${myOpen === 1 ? "" : "s"} — you can finish them during cleanup.`}
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={() => setConfirm(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.primary}
            onClick={async () => {
              if (await perform.endWorkPeriod(p.id)) router.push(routes.cleanup(p.id));
            }}
          >
            Start cleanup period
          </button>
        </div>
      </Dialog>
    </section>
  );
}
