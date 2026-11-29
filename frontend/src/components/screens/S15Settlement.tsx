"use client";

// S15 / Settlement result. 멤버별 환급·인수 보상·최종 금액, 내 정산금 받기 → S16 기여 보고서. 소유자: D

import Link from "next/link";
import { useState } from "react";

import { Breadcrumb, memberIndex, ProjectGate } from "@/components/project/ProjectGate";
import { Avatar } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, card, cn } from "@/components/ui/styles";
import { ME, notify, poolUnits, routes, settlementResults, shortWallet, usdc, useDemo, type Project, perform, isServiceSession} from "@/lib/app";

export function S15Settlement() {
  return <ProjectGate allowed={["settled"]}>{(p) => <Settlement project={p} />}</ProjectGate>;
}

function Settlement({ project: p }: { project: Project }) {
  const [claimOpen, setClaimOpen] = useState(false);
  /** 정산금을 받을 지갑 = 현재 세션 지갑 (실제 지갑 또는 데모 지갑) */
  const session = useDemo()?.wallet ?? null;
  const results = settlementResults(p);
  const mine = results.find((r) => r.wallet === ME.wallet);
  const claimed = !!p.members.find((m) => m.wallet === ME.wallet)?.claimed;
  const anyRedistributed = results.some((r) => r.redistributed > 0);
  const service = isServiceSession();
  // 서비스 모드: 환급·인수 보상은 승인 때 이미 지급됐다. 수령(claim)으로 받는 것은 미완료분 정산 몫뿐이다
  const claimable = service ? (mine?.redistributed ?? 0) : (mine?.final ?? 0);

  const breakdown = mine
    ? [
        `${usdc(mine.refund)} refund`,
        mine.takeover > 0 && `${usdc(mine.takeover)} takeover reward`,
        mine.redistributed > 0 && `${usdc(mine.redistributed)} unfinished-work share`,
      ]
        .filter(Boolean)
        .join(" + ")
    : "";

  return (
    <section aria-labelledby="settlement-title">
      <Breadcrumb project={p} />
      <div className="mb-[26px] flex flex-wrap items-center justify-between gap-4">
        <h2 id="settlement-title" className="text-[28px] font-bold tracking-tight max-[680px]:text-[23px]">
          Settlement result
        </h2>
        <span className="inline-flex items-center gap-2 rounded-md bg-success-soft px-2.5 py-1.5 text-xs text-success-ink">
          <span className="size-2 rounded-full bg-success" />
          Completed
        </span>
      </div>

      <div className="grid grid-cols-[minmax(0,2.05fr)_minmax(280px,1fr)] items-start gap-5 max-[1120px]:grid-cols-1">
        <section className={cn(card, "min-w-0 p-6 max-[1120px]:p-5")} aria-label="Final team payouts">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[560px] text-left">
              <thead>
                <tr className="border-b border-line text-xs text-ink-muted">
                  {["Member", "Completion", "Refund", "Takeover reward", ...(anyRedistributed ? ["Unfinished share"] : []), "Final"].map((h, i, all) => (
                    <th key={h} className={cn("whitespace-nowrap pb-[18px] pr-3 font-normal", i === all.length - 1 && "pr-0 text-right")}>
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {results.map((r) => (
                  <tr key={r.wallet} className="border-b border-line text-sm last:border-0">
                    <td className="whitespace-nowrap py-5 pr-3">
                      <span className="flex items-center gap-2.5 font-semibold">
                        <Avatar name={r.name} index={memberIndex(p, r.wallet)} />
                        {r.name}
                        {r.wallet === ME.wallet && <span className="text-[11px] font-medium text-brand-light">· You</span>}
                      </span>
                    </td>
                    <td className={cn("py-5 pr-3", r.completion === 0 && "text-ink-muted")}>{Math.round(r.completion * 100)}%</td>
                    <td className="py-5 pr-3">{usdc(r.refund, false)}</td>
                    <td className={cn("py-5 pr-3", r.takeover ? "font-semibold text-brand-ink" : "text-ink-muted")}>{r.takeover ? `+${usdc(r.takeover, false)}` : "—"}</td>
                    {anyRedistributed && <td className={cn("py-5 pr-3", r.redistributed ? "text-brand-ink" : "text-ink-muted")}>{r.redistributed ? `+${usdc(r.redistributed, false)}` : "—"}</td>}
                    <td className="py-5 text-right font-bold tabular-nums" data-testid={`final-${r.name}`}>
                      {usdc(r.final, false)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-[22px] text-xs leading-relaxed text-ink-muted">All amounts in USDC. Final payouts sum to {usdc(poolUnits(p))}.</p>
        </section>

        <div className="grid gap-[18px]">
          {mine && (
            <section className={cn(card, "flex min-h-[318px] flex-col border-brand-soft p-6 max-[1120px]:min-h-[250px]")}>
              <p className="mb-6 text-[11px] font-semibold uppercase tracking-wider text-ink-muted">{mine.name} · Your final payout</p>
              <h3 className="mb-1 text-[26px] font-bold tracking-tight">{claimed ? "You received" : "You receive"}</h3>
              <p className="mb-5 text-[40px] font-bold leading-tight tracking-tight text-brand-ink max-[680px]:text-[34px]" data-testid="my-payout">
                {usdc(mine.final)}
              </p>
              <p className="mb-[26px] text-[13px] leading-relaxed text-ink-muted">
                {breakdown}
                {service && !claimed && claimable === 0 && <span className="mt-1 block text-ink-dim">Refunds were already paid to your wallet when your tasks were approved.</span>}
              </p>
              <button
                type="button"
                className={cn(
                  "mt-auto flex min-h-11 w-full items-center justify-center gap-2 rounded-lg text-[13px] font-semibold",
                  claimed ? "cursor-default bg-success-soft text-success-ink" : "bg-linear-to-r from-brand-from to-brand-to text-white hover:brightness-110",
                )}
                disabled={claimed || claimable === 0}
                onClick={() => setClaimOpen(true)}
              >
                <Icon name="wallet" />
                {claimed ? (service ? "Received" : "Received (mock)") : claimable === 0 ? "Nothing left to claim" : service ? `Claim ${usdc(claimable)}` : "Receive to my wallet"}
              </button>
              {claimed && (
                <p className="mt-3 text-xs text-success-ink" role="status">
                  {service ? "Paid to your wallet on-chain." : "Mock receipt recorded. No funds were transferred."}
                </p>
              )}
            </section>
          )}
          <Link href={routes.report(p.id)} className={cn(btn.secondary, "w-full bg-card text-brand-ink")}>
            View contribution report <Icon name="arrow" className="size-4" />
          </Link>
        </div>
      </div>

      <Dialog open={claimOpen} onClose={() => setClaimOpen(false)} labelledBy="claim-title" className="w-[min(500px,calc(100vw-32px))]">
        <DialogTitle id="claim-title" onClose={() => setClaimOpen(false)}>
          Receive to my wallet
        </DialogTitle>
        <p className="text-sm leading-relaxed text-ink-muted">
          Receive your final payout of <strong className="text-ink">{usdc(mine?.final ?? 0)}</strong> to your connected wallet.
        </p>
        <div className="my-[18px] flex justify-between gap-2 rounded-lg bg-panel p-3.5 text-[13px]">
          <span>Connected wallet</span>
          <strong>{shortWallet(session ?? ME.wallet)}</strong>
        </div>
        <p className="text-xs leading-relaxed text-ink-dim">Mock mode · confirmation does not execute a blockchain transaction.</p>
        <div className="mt-5 flex gap-2.5 [&>*]:flex-1">
          <button type="button" className={btn.secondary} onClick={() => setClaimOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.primary}
            onClick={async () => {
              setClaimOpen(false);
              if (await perform.claim(p.id)) notify(isServiceSession() ? "Payout received." : "Payout received (mock).");
            }}
          >
            Confirm receipt
          </button>
        </div>
      </Dialog>
    </section>
  );
}
