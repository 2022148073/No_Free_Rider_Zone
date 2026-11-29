"use client";

// S10 / Agreement signing. The project starts when everyone signs → S11. Requesting changes returns to S7. Owner: D

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { CancelNotice } from "@/components/project/CancelNotice";
import { Breadcrumb, ProjectGate } from "@/components/project/ProjectGate";
import { DemoBar } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, card, cn, input, label } from "@/components/ui/styles";
import { actions, dueLabel, memberName, ME, notify, routes, totalPoints, usdc, useNow, type Project, perform, isServiceSession} from "@/lib/app";

export function S10AgreementSigning() {
  return <ProjectGate allowed={["signing", "active", "cleanup", "settled"]}>{(p) => <Signing project={p} />}</ProjectGate>;
}

function Signing({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [signOpen, setSignOpen] = useState(false);
  const [changeOpen, setChangeOpen] = useState(false);
  const [note, setNote] = useState("");
  const me = p.members.find((m) => m.wallet === ME.wallet);
  const signedCount = p.members.filter((m) => m.signed).length;
  const started = p.status !== "signing";

  const requestChanges = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!note.trim()) return;
    setChangeOpen(false);
    if (!(await perform.requestChanges(p.id, note))) return;
    notify("Change request sent. The agreement is back in editing.");
    router.push(routes.agreement(p.id));
  };

  return (
    <section aria-labelledby="signing-title">
      <Breadcrumb project={p} />
      <CancelNotice project={p} />
      <h2 id="signing-title" className="mb-[22px] text-[28px] font-bold tracking-tight">
        Agreement signing
      </h2>
      <div className="grid grid-cols-[minmax(0,2.05fr)_minmax(270px,1fr)] items-stretch gap-5 max-[1100px]:grid-cols-[minmax(0,1.65fr)_minmax(240px,1fr)] max-[1100px]:gap-3.5 max-[900px]:grid-cols-1">
        <section className={cn(card, "p-[22px]")}>
          <h3 className="mb-6 text-base font-semibold">
            {totalPoints(p.tasks)} points · {usdc(p.depositUnits)} deposit per person
          </h3>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[490px] table-fixed text-left text-[13px]">
              <thead>
                <tr className="text-[11px] text-ink-dim">
                  <th className="w-[31%] pb-3 font-medium">Task / assignee</th>
                  <th className="w-[12%] pb-3 font-medium">Points</th>
                  <th className="w-[17%] pb-3 font-medium">Due</th>
                  <th className="w-[40%] pb-3 font-medium">Completion criteria</th>
                </tr>
              </thead>
              <tbody>
                {p.tasks.map((t) => (
                  <tr key={t.id} className="border-t border-line align-top text-ink-soft">
                    <td className="py-5 pr-3">
                      <span className="mb-1.5 block text-sm font-semibold leading-snug text-ink">{t.title}</span>
                      <span className="text-xs text-ink-muted">{memberName(p, t.originalAssignee ?? t.assignee)}</span>
                    </td>
                    <td className="py-5 pr-3">{t.points}</td>
                    <td className="py-5 pr-3">{dueLabel(t.due, now)}</td>
                    <td className="py-5">
                      <ul className="grid gap-1 text-xs">
                        {t.criteria.map((c) => (
                          <li key={c} className="flex items-baseline gap-2">
                            <span className="size-2 shrink-0 rounded-[2px] border border-ink-dim" />
                            {c}
                          </li>
                        ))}
                      </ul>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <aside className={cn(card, "flex flex-col p-[22px]")} aria-labelledby="team-sign-title">
          <h3 id="team-sign-title" className="mb-1.5 text-[21px] font-bold tracking-tight">
            Team signatures
          </h3>
          <p className="mb-6 text-[13px] text-ink-muted" aria-live="polite" data-testid="sign-count">
            {signedCount} of {p.members.length} signed
          </p>
          <div className="mb-6 grid gap-1">
            {p.members.map((m) => (
              <div key={m.wallet} className="flex min-h-[49px] items-center justify-between gap-3 border-b border-line text-sm last:border-0">
                <span>
                  {m.name} {m.wallet === ME.wallet && <span className="text-xs text-brand-light">· You</span>}
                </span>
                <span
                  className={cn(
                    "inline-flex min-w-[104px] items-center gap-2 whitespace-nowrap rounded-md px-2.5 py-1.5 text-xs font-medium",
                    m.signed ? "bg-success-soft text-success-ink" : "bg-warning-soft text-warning-ink",
                  )}
                >
                  <span className={cn("size-1.5 rounded-full", m.signed ? "bg-success" : "bg-warning")} />
                  {m.signed ? "Signed" : "Not signed"}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-auto">
            {started ? (
              <>
                <p className="mb-5 text-[13px] leading-relaxed text-success-ink">Everyone signed. The tasks, points, and deposit rules are locked and the project has started.</p>
                <Link href={routes.dashboard(p.id)} className={cn(btn.primary, "h-11 w-full")}>
                  Open project dashboard
                </Link>
              </>
            ) : (
              <>
                <p className="mb-5 text-[13px] leading-relaxed text-ink-muted">Signing locks the agreed tasks, points, and deposit rules for everyone.</p>
                <button type="button" className={cn(btn.primary, "h-11 w-full")} disabled={me?.signed} onClick={() => setSignOpen(true)}>
                  {me?.signed ? "Signed" : "Agree and sign"}
                </button>
                <button type="button" className={cn(btn.secondary, "mt-3 min-h-11 w-full")} disabled={me?.signed} onClick={() => setChangeOpen(true)}>
                  Request changes
                </button>
                {me?.signed && <p className="mt-3 text-xs leading-relaxed text-brand-ink">Signature recorded. Waiting for the remaining teammates.</p>}
              </>
            )}
          </div>
        </aside>
      </div>

      {!started && me?.signed && (
        <div className="mt-5">
          <DemoBar note="Other teammates sign from their own wallets.">
            <button type="button" className={btn.secondary} onClick={() => actions.simulateSignatures(p.id)}>
              Simulate remaining signatures
            </button>
          </DemoBar>
        </div>
      )}

      <Dialog open={signOpen} onClose={() => setSignOpen(false)} labelledBy="sign-title" className="w-[min(480px,calc(100%-32px))]">
        <DialogTitle id="sign-title">Agree and sign</DialogTitle>
        <p className="text-sm leading-relaxed text-ink-muted">Confirm that you agree to the assigned tasks, points, completion criteria, and deposit rules.</p>
        <p className="mt-3 text-xs text-ink-dim">
          {isServiceSession() ? "Your wallet will ask you to approve the sign_agreement transaction." : "Confirm to record your signature."}
        </p>
        <div className="mt-5 flex justify-end gap-2.5">
          <button type="button" className={btn.secondary} onClick={() => setSignOpen(false)}>
            Cancel
          </button>
          <button
            type="button"
            className={btn.primary}
            onClick={async () => {
              setSignOpen(false);
              if (await perform.sign(p.id)) notify("Signature recorded.");
            }}
          >
            Confirm signature
          </button>
        </div>
      </Dialog>

      <Dialog open={changeOpen} onClose={() => setChangeOpen(false)} labelledBy="change-title" className="w-[min(480px,calc(100%-32px))]">
        <form onSubmit={requestChanges}>
          <DialogTitle id="change-title">Request changes</DialogTitle>
          <label htmlFor="change-note" className={label}>
            What would you like to change?
          </label>
          <textarea id="change-note" required value={note} onChange={(e) => setNote(e.target.value)} placeholder="Describe the changes you would like your team to review..." className={cn(input, "min-h-[100px]")} />
          <div className="mt-5 flex justify-end gap-2.5">
            <button type="button" className={btn.secondary} onClick={() => setChangeOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={btn.primary}>
              Send request
            </button>
          </div>
        </form>
      </Dialog>
    </section>
  );
}
