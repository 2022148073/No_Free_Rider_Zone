"use client";

// S4 / Notifications · invitation. Review an invited project and join with a deposit → S5. Owner: C

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { btn, card, cn } from "@/components/ui/styles";
import {
  actions,
  daysLeft,
  memberName,
  ME,
  needsMyReview,
  notify,
  routes,
  sessionName,
  usdc,
  useDemo,
  useNow,
  type Invitation,
  type Project,
} from "@/lib/app";

const RULES = ["You get back what you complete", "Unfinished work goes to whoever takes it over", "Everyone signs the team agreement before it starts"];

export function S04Invitation() {
  const state = useDemo();
  if (!state) return null;

  const reviews = state.projects.flatMap((p) => p.tasks.filter((t) => needsMyReview(t, ME.wallet)).map((t) => ({ p, t })));

  return (
    <section aria-labelledby="invite-title">
      <p className="mb-3 text-xs uppercase tracking-wider text-ink-dim">Notifications</p>
      {state.invitations.length === 0 && reviews.length === 0 && (
        <div className={cn(card, "p-8 text-center")}>
          <h2 id="invite-title" className="text-xl font-bold">
            You&apos;re all caught up
          </h2>
          <p className="mb-5 mt-2 text-sm text-ink-muted">No new invitations or review requests.</p>
          <Link href={routes.projects} className={btn.primary}>
            Go to My Projects
          </Link>
        </div>
      )}

      {state.invitations.map((inv) => {
        const p = state.projects.find((x) => x.id === inv.projectId);
        return p ? <InvitationCard key={inv.projectId} invitation={inv} project={p} /> : null;
      })}

      {reviews.length > 0 && (
        <div className="mt-8">
          <h2 className="mb-3 text-lg font-semibold">Review requests</h2>
          <ul className="grid gap-2">
            {reviews.map(({ p, t }) => (
              <li key={t.id} className={cn(card, "flex flex-wrap items-center gap-3 px-4 py-3 text-sm")}>
                <span>
                  <strong className="font-semibold">{t.title}</strong> by {memberName(p, t.assignee)} · {p.name}
                </span>
                <Link href={routes.review(p.id, t.id)} className={cn(btn.ghost, "ml-auto")}>
                  Review submission →
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

function InvitationCard({ invitation, project: p }: { invitation: Invitation; project: Project }) {
  const router = useRouter();
  const now = useNow();
  const state = useDemo();
  const [agree, setAgree] = useState(true);
  const full = p.members.length >= p.teamSize;

  const join = () => {
    actions.joinProject(p.id);
    notify(`Joined ${p.name} with a ${usdc(p.depositUnits)} deposit.`);
    router.push(routes.waiting(p.id));
  };

  return (
    <div className="mb-8">
      <h2 id="invite-title" className="mb-2.5 text-[34px] font-bold leading-tight tracking-tight max-[680px]:text-[28px]">
        You&apos;re invited
      </h2>
      <p className="mb-[26px] text-[15px] leading-normal text-ink-muted">Review the project and the rules before joining.</p>
      <div className="grid grid-cols-2 items-stretch gap-5 max-[1000px]:gap-3.5 max-[520px]:grid-cols-1">
        <article className={cn(card, "flex flex-col rounded-[14px] p-6 max-[1000px]:p-4")}>
          <span className="mb-[22px] self-start rounded-lg bg-brand-soft px-3 py-1.5 text-xs font-semibold text-brand-ink">Recruiting</span>
          <h3 className="mb-2.5 text-[23px] font-bold leading-snug">{p.name}</h3>
          <p className="mb-[27px] text-sm text-ink-muted">Created by {memberName(p, p.leader)} · Team leader</p>
          <div className="mb-7 grid grid-cols-2 gap-3.5">
            <Stat value={usdc(p.depositUnits)} label="Deposit per person" />
            <Stat value={daysLeft(p.deadline, now).replace(" left", "")} label="Project deadline" />
          </div>
          <p className="mb-3 text-[15px] font-semibold">
            {p.members.length}/{p.teamSize} joined
          </p>
          <div className="flex flex-wrap gap-2">
            {p.members.map((m) => (
              <span key={m.wallet} className="rounded-lg border border-line bg-subcard px-3 py-2 text-[13px] text-ink-soft">
                {m.name}
              </span>
            ))}
            <span className="rounded-lg border border-dashed border-brand-light bg-subcard px-3 py-2 text-[13px] text-brand-ink">{state ? sessionName(state) : ME.name} · You</span>
          </div>
          <p className="mt-4 text-xs text-ink-dim">Invited by {memberName(p, invitation.from)}</p>
        </article>

        <article className={cn(card, "flex flex-col rounded-[14px] p-6 max-[1000px]:p-4")}>
          <h3 className="mb-6 text-[23px] font-bold leading-snug">Key rules</h3>
          <ol className="mb-[26px] grid gap-4">
            {RULES.map((r, i) => (
              <li key={r} className="flex items-start gap-3 text-[15px] leading-relaxed text-ink-soft">
                <span className="grid size-6 shrink-0 place-items-center rounded-[7px] bg-subcard text-xs font-bold text-ink">{i + 1}</span>
                {r}
              </li>
            ))}
          </ol>
          <div className="mt-auto">
            <label className="mb-5 flex cursor-pointer items-center gap-2.5 text-sm text-ink-soft">
              <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="size-[18px] accent-brand" />I understand the rules
            </label>
            <button type="button" className={cn(btn.primary, "h-12 w-full text-[15px] font-bold")} disabled={!agree || full} onClick={join}>
              Join with {usdc(p.depositUnits)} deposit
            </button>
            {full && <p className="mt-3 text-[13px] text-warning-ink">This team is already full.</p>}
            <button
              type="button"
              className={cn(btn.ghost, "mt-3 text-ink-muted")}
              onClick={() => {
                actions.declineInvitation(p.id);
                notify("Invitation declined.");
              }}
            >
              Decline invitation
            </button>
          </div>
        </article>
      </div>
    </div>
  );
}

function Stat({ value, label }: { value: string; label: string }) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-subcard p-4 max-[1000px]:p-3">
      <div className="mb-2 text-[22px] font-bold leading-tight max-[1000px]:text-[19px]">{value}</div>
      <div className="text-[13px] text-ink-muted">{label}</div>
    </div>
  );
}
