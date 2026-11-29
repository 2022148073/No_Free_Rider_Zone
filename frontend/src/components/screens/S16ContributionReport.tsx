"use client";

// S16 / Contribution report. 읽기 전용 기여 보고서 (링크 복사·PDF 저장은 브라우저 인쇄). 소유자: D

import Link from "next/link";
import { useState } from "react";

import { memberIndex, ProjectGate } from "@/components/project/ProjectGate";
import { Avatar } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, card, cn } from "@/components/ui/styles";
import { allWorkDone, formatDateTime, memberName, ME, notify, routes, settlementResults, totalPoints, usdc, type Project, type Task } from "@/lib/app";

export function S16ContributionReport() {
  // 정산 후, 또는 마감 전에 모든 태스크가 승인돼 끝난 경우 (온체인 정산은 마감 후)
  return (
    <ProjectGate allowed={["settled", "active", "cleanup"]}>
      {(p) =>
        p.status === "settled" || allWorkDone(p) ? (
          <Report project={p} />
        ) : (
          <p className="mx-auto mt-12 max-w-md text-center text-sm text-ink-muted">The contribution report opens after settlement, or once every task is approved.</p>
        )
      }
    </ProjectGate>
  );
}

function Report({ project: p }: { project: Project }) {
  const [evidence, setEvidence] = useState<Task | null>(null);
  const results = settlementResults(p);
  const donePoints = totalPoints(p.tasks.filter((t) => t.status === "done"));

  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      notify("Report link copied. This mock link does not grant public access.");
    } catch {
      notify("Copy unavailable. Copy the address bar URL instead.");
    }
  };

  return (
    <section aria-labelledby="contribution-title">
      <div className="mb-[22px] flex items-center justify-between gap-3.5 print:hidden">
        <Link href={routes.settlement(p.id)} className="inline-flex items-center gap-2 text-xs text-ink-muted hover:text-brand-ink">
          <Icon name="arrow" className="size-[15px] rotate-180" />
          Back to settlement
        </Link>
        <span className="rounded-md bg-subcard px-2.5 py-1.5 text-[11px] text-ink-muted">Read-only report</span>
      </div>
      <p className="mb-3 text-xs text-ink-dim">Contribution report</p>
      <div className="mb-7 flex flex-wrap items-center justify-between gap-[18px]">
        <div className="flex flex-wrap items-center gap-3.5">
          <h2 id="contribution-title" className="text-[28px] font-bold tracking-tight max-[680px]:text-[23px]">
            {p.name}
          </h2>
          <span className="inline-flex items-center gap-2 whitespace-nowrap rounded-md bg-success-soft px-2.5 py-1.5 text-[11px] text-success-ink">
            <span className="size-2 rounded-full bg-success" />
            Project completed · {donePoints} approved points
          </span>
        </div>
        <div className="flex gap-2.5 print:hidden max-[680px]:w-full [&>*]:max-[680px]:flex-1">
          <button type="button" className={btn.secondary} onClick={copyLink}>
            <Icon name="copy" className="size-4" />
            Copy link
          </button>
          <button type="button" className={btn.secondary} onClick={() => window.print()}>
            <Icon name="download" className="size-4" />
            Save as PDF
          </button>
        </div>
      </div>

      <div className="mb-[22px] grid grid-cols-4 gap-4 max-[1150px]:grid-cols-2 max-[680px]:gap-2.5 max-[380px]:grid-cols-1" aria-label="Member contributions and final payouts">
        {results.map((r) => (
          <article key={r.wallet} className={cn(card, "min-w-0 p-5 max-[680px]:p-3.5", r.wallet === ME.wallet && "border-brand-soft")}>
            <div className="mb-3.5 flex items-center gap-2.5 text-[15px] font-semibold">
              <Avatar name={r.name} index={memberIndex(p, r.wallet)} />
              {r.name}
              {r.wallet === ME.wallet && <span className="text-[11px] font-medium text-brand-light">· You</span>}
            </div>
            <p className="mb-[18px] min-h-9 text-xs leading-relaxed text-ink-muted">
              {r.takeoverPoints > 0 ? `${r.ownDonePoints} own + ${r.takeoverPoints} takeover points` : `${r.ownDonePoints} confirmed points`}
              {r.ownPoints > r.ownDonePoints && ` · ${r.ownPoints - r.ownDonePoints} unfinished`}
            </p>
            <div className="flex flex-col gap-1 border-t border-line pt-3.5">
              <strong className={cn("text-[23px] font-bold tabular-nums tracking-tight max-[680px]:text-[19px]", r.wallet === ME.wallet && "text-brand-ink")}>{usdc(r.final)}</strong>
              <span className="text-xs text-ink-muted">Final payout</span>
            </div>
          </article>
        ))}
      </div>

      <section className={cn(card, "p-6 max-[680px]:p-[18px]")} aria-labelledby="history-title">
        <h3 id="history-title" className="mb-6 text-lg font-semibold tracking-tight">
          Task history and evidence
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left">
            <thead>
              <tr className="border-b border-line text-xs text-ink-muted">
                <th className="pb-3 pr-3 font-normal">Task</th>
                <th className="pb-3 pr-3 font-normal">Submitted by / time</th>
                <th className="pb-3 pr-3 font-normal">Approved by</th>
                <th className="pb-3 text-right font-normal">Evidence</th>
              </tr>
            </thead>
            <tbody>
              {p.tasks.map((t) => (
                <tr key={t.id} className="border-b border-line text-[13px] last:border-0">
                  <td className="w-[30%] py-5 pr-3 font-semibold">{t.title}</td>
                  <td className="w-[30%] py-5 pr-3 text-ink-soft">
                    {t.submission ? memberName(p, t.assignee) : "Not submitted"}
                    {t.originalAssignee && <span className="ml-1 inline-flex rounded bg-brand-soft px-1.5 py-0.5 text-[10px] text-brand-ink">Takeover</span>}
                    {t.submission && <span className="mt-1 block text-[11px] text-ink-muted">{formatDateTime(t.submission.at)}</span>}
                  </td>
                  <td className="w-[25%] py-5 pr-3 text-ink-soft">{t.status === "done" ? t.approvedBy.map((w) => memberName(p, w)).join(", ") : <span className="text-ink-muted">Unfinished</span>}</td>
                  <td className="w-[15%] py-5 text-right">
                    {t.submission ? (
                      <button type="button" className={cn(btn.ghost, "justify-end text-[13px]")} onClick={() => setEvidence(t)}>
                        evidence <Icon name="external" className="size-[13px]" />
                      </button>
                    ) : (
                      <span className="text-ink-muted">—</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {evidence?.submission && (
        <Dialog open onClose={() => setEvidence(null)} labelledBy="evidence-title" className="w-[min(500px,calc(100vw-32px))]">
          <DialogTitle id="evidence-title" onClose={() => setEvidence(null)}>
            Evidence
          </DialogTitle>
          <div className="rounded-[9px] border border-line bg-panel p-[18px] text-[13px] leading-relaxed text-ink-muted">
            <strong className="mb-1.5 block text-ink">
              {evidence.title} · {memberName(p, evidence.assignee)}
            </strong>
            {evidence.submission.url && <p className="break-all text-brand-ink">{evidence.submission.url}</p>}
            {evidence.submission.fileName && <p>📎 {evidence.submission.fileName}</p>}
            {evidence.submission.note && <p>“{evidence.submission.note}”</p>}
            <p className="mt-2 text-xs text-ink-dim">Mock evidence · links and files are not stored in this prototype.</p>
          </div>
          <div className="mt-5 flex justify-end">
            <button type="button" className={btn.secondary} onClick={() => setEvidence(null)}>
              Close
            </button>
          </div>
        </Dialog>
      )}
    </section>
  );
}
