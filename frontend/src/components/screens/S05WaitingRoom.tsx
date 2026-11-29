"use client";

// S5 / Waiting room. Deposit status, invite link, working style (S6), and on to the agreement (S7). Owner: C

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { Breadcrumb, ProjectGate } from "@/components/project/ProjectGate";
import { DemoBar } from "@/components/ui/Badges";
import { btn, card, cn } from "@/components/ui/styles";
import { CancelNotice } from "@/components/project/CancelNotice";
import { actions, countdown, isServiceSession, ME, paidCount, perform, poolUnits, routes, usdc, useNow, type Project } from "@/lib/app";

export function S05WaitingRoom() {
  return <ProjectGate allowed={["recruiting", "cancelled"]}>{(p) => <WaitingRoom project={p} />}</ProjectGate>;
}

function WaitingRoom({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [copy, setCopy] = useState<"idle" | "done" | "failed">("idle");
  const ready = p.status === "recruiting" && p.members.length === p.teamSize && p.members.every((m) => m.paid);
  const me = p.members.find((m) => m.wallet === ME.wallet);
  const service = isServiceSession();
  const leader = p.leader === ME.wallet;
  // Service mode uses the real invite link issued by the server. If this browser has no code, the leader gets a new one on copy
  const shownLink = service ? (p.inviteCode ? `${window.location.host}/invite/${p.inviteCode}` : leader ? "Copy to create a new invite link" : "Ask the leader for the invite link") : `nofreerider.zone/join/${p.inviteCode}`;
  const open = p.teamSize - p.members.length;

  const copyLink = async () => {
    const link = await perform.inviteLink(p.id, window.location.origin);
    if (!link) return setCopy("failed");
    try {
      await navigator.clipboard.writeText(link);
      setCopy("done");
    } catch {
      setCopy("failed");
    }
  };

  // Service mode: move on only after lock_members finishes on-chain. Leader only
  const write = async () => {
    if (await perform.startAgreement(p.id)) router.push(routes.agreement(p.id));
  };
  const canWrite = ready && (!service || leader);

  return (
    <section aria-labelledby="waiting-title">
      <Breadcrumb project={p} />
      <h2 id="waiting-title" className="mb-[22px] text-[28px] font-bold tracking-tight max-[760px]:text-2xl">
        Waiting room
      </h2>
      <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)] items-stretch gap-5 max-[1000px]:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)] max-[1000px]:gap-3.5 max-[760px]:grid-cols-1">
        <div className="flex min-w-0 flex-col gap-4">
          <article className={cn(card, "flex min-h-[320px] flex-1 flex-col p-[22px] max-[760px]:min-h-0")}>
            <CancelNotice project={p} />
            {service && p.status !== "cancelled" && <ChainNotice project={p} paid={!!me?.paid} />}
            <h3 className="mb-1.5 text-xl font-bold">{ready ? "Ready to write your agreement" : "Waiting for all deposits"}</h3>
            <p className="mb-5 text-[13px] text-ink-muted">
              {ready ? `All ${p.teamSize} teammates have paid.` : `${paidCount(p)} of ${p.teamSize} teammates have paid.`} Total pool: {usdc(poolUnits(p))}.
            </p>
            <div className="overflow-x-auto">
              <table aria-label="Team deposit status" className="w-full whitespace-nowrap text-left text-[13px]">
                <thead>
                  <tr className="text-[11px] text-ink-dim">
                    <th className="pb-3 pr-2.5 font-medium">Member</th>
                    <th className="pb-3 pr-2.5 font-medium">Role</th>
                    <th className="pb-3 pr-2.5 font-medium">Deposit</th>
                    <th className="pb-3 font-medium">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {p.members.map((m) => (
                    <tr key={m.wallet} className="h-12 border-t border-line text-ink-soft">
                      <td className="pr-2.5 font-medium text-ink">
                        {m.name}
                        {m.wallet === ME.wallet && <span className="ml-1 text-xs text-brand-light">· You</span>}
                      </td>
                      <td className="pr-2.5">{m.wallet === p.leader ? "Team leader" : "Teammate"}</td>
                      <td className="pr-2.5">{usdc(p.depositUnits)}</td>
                      <td>
                        <PaidBadge paid={m.paid} />
                      </td>
                    </tr>
                  ))}
                  {Array.from({ length: open }, (_, i) => (
                    <tr key={`open-${i}`} className="h-12 border-t border-line text-ink-dim">
                      <td className="pr-2.5">Open seat</td>
                      <td className="pr-2.5">—</td>
                      <td className="pr-2.5">{usdc(p.depositUnits)}</td>
                      <td>
                        <PaidBadge paid={false} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
          <article className={cn(card, "p-[22px]")}>
            <h3 className="mb-3 text-[13px] font-semibold text-ink-soft">Invite link</h3>
            <div className="flex items-center justify-between gap-3 max-[1000px]:flex-wrap">
              <span className="select-all break-all text-[13px] text-ink-muted">{shownLink}</span>
              <button type="button" className={btn.secondary} onClick={copyLink} disabled={service && !leader && !p.inviteCode}>
                {copy === "done" ? "Copied!" : "Copy link"}
              </button>
            </div>
            {copy === "failed" && <p className="mt-3 text-xs text-warning-ink">Copy unavailable. Select the invite link to copy it manually.</p>}
          </article>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <article className={cn(card, "flex flex-1 flex-col p-[22px]")}>
            <span className="mb-4 self-start rounded-md bg-subcard px-2.5 py-1 text-[11px] text-ink-muted">Optional</span>
            <h3 className="mb-[22px] text-[19px] font-semibold leading-snug max-[1000px]:text-[17px]">
              Tell us your working style
              <br />
              (1 min, optional)
            </h3>
            {me?.workingStyle && <p className="mb-3 text-xs text-brand-ink">Saved · {me.workingStyle.good.join(", ") || "No preferred roles"}</p>}
            <Link href={routes.workingStyle(p.id)} className={cn(btn.soft, "mt-auto w-full whitespace-normal text-[13px]")}>
              {me?.workingStyle ? "Edit my working style →" : "Add my working style →"}
            </Link>
          </article>
          <article className={cn(card, "flex flex-1 flex-col p-[22px]")}>
            <h3 className="mb-3 text-[13px] font-semibold text-ink-soft">Deposit deadline</h3>
            <p className="mb-[23px] text-[23px] font-bold tracking-tight max-[1000px]:text-[19px]">{countdown(p.depositDeadline, now)}</p>
            <button type="button" className={cn(btn.primary, "mt-auto h-[42px] w-full")} disabled={!canWrite} onClick={write}>
              {ready && service && !leader ? "Waiting for the leader to start" : "Write team agreement"}
            </button>
            <p className="mt-4 text-xs leading-relaxed text-ink-muted">
              If the team cancels before starting,
              <br />
              everyone gets a full refund.
            </p>
          </article>
        </div>
      </div>

      {!ready && (
        <div className="mt-5">
          <DemoBar note="Teammates join through the invite link.">
            <button type="button" className={btn.secondary} onClick={() => actions.simulateDeposits(p.id)}>
              Simulate remaining deposits
            </button>
          </DemoBar>
        </div>
      )}
    </section>
  );
}

function PaidBadge({ paid }: { paid: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex min-w-[78px] items-center gap-2 rounded-md px-2.5 py-1 text-xs font-medium",
        paid ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning-ink",
      )}
    >
      <span className={cn("size-1.5 rounded-full", paid ? "bg-success" : "bg-warning")} />
      {paid ? "Paid" : "Pending"}
    </span>
  );
}

/** Service mode: on-chain status notice + real transaction buttons (retry create, deposit and join) */
function ChainNotice({ project: p, paid }: { project: Project; paid: boolean }) {
  const leader = p.leader === ME.wallet;
  if (p.chain === undefined) return <p className="mb-4 rounded-lg bg-subcard px-3 py-2 text-xs text-ink-muted">Loading on-chain status…</p>;
  if (p.chain === null) {
    return (
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-warning-soft px-3 py-2.5 text-xs text-warning-ink">
        <span className="flex-1">Not on-chain yet. {leader ? "Create the project and deposit to open it to your team." : "Waiting for the leader to create it on-chain."}</span>
        {leader && (
          <button type="button" className={btn.primary} onClick={() => actions.retryCreateOnChain(p.id)}>
            Create on-chain &amp; deposit
          </button>
        )}
      </div>
    );
  }
  if (paid) return null;
  return (
    <div className="mb-4 flex flex-wrap items-center gap-3 rounded-lg bg-brand-soft px-3 py-2.5 text-xs text-brand-ink">
      <span className="flex-1">Deposit {usdc(p.depositUnits)} to join this team on-chain.</span>
      <button type="button" className={btn.primary} onClick={() => actions.deposit(p.id)}>
        Deposit &amp; join
      </button>
    </div>
  );
}
