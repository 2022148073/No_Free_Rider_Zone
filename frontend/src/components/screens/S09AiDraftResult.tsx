"use client";

// S9 / AI draft result. Review the proposed tasks, team balance and warnings, then regenerate or apply to S7. Owner: D

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { memberIndex } from "@/components/project/ProjectGate";
import { TaskEditDialog } from "@/components/task/TaskEditDialog";
import { Avatar } from "@/components/ui/Badges";
import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, cn, sectionLabel } from "@/components/ui/styles";
import {
  actions,
  draftWarnings,
  DRAFT_MIN,
  dueLabel,
  memberName,
  minDraftCount,
  notify,
  overloadLimit,
  pointsByMember,
  routes,
  totalPoints,
  useDemo,
  useNow,
  type Project,
  type Task,
  perform,
} from "@/lib/app";

export function S09AiDraftResult() {
  const { projectId } = useParams<{ projectId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  if (!project || project.status !== "agreement") return null;
  return <Result project={project} />;
}

function Result({ project: p }: { project: Project }) {
  const router = useRouter();
  const now = useNow();
  const [editing, setEditing] = useState<Task | null>(null);
  const [regenOpen, setRegenOpen] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [regenError, setRegenError] = useState<string | null>(null);
  const close = () => router.push(routes.agreement(p.id));
  const draft = p.draft;

  if (!draft) {
    return (
      <Dialog open onClose={close} labelledBy="no-draft-title">
        <DialogTitle id="no-draft-title" onClose={close}>
          No draft yet
        </DialogTitle>
        <p className="text-sm text-ink-muted">Generate a draft from your assignment brief first.</p>
        <div className="mt-5 flex justify-end">
          <Link href={routes.draftSetup(p.id)} className={btn.primary}>
            Go to setup
          </Link>
        </div>
      </Dialog>
    );
  }

  const loads = pointsByMember(p, draft.tasks);
  const limit = overloadLimit(p.members.length);
  const warnings = draftWarnings(p, draft.tasks);

  const use = async () => {
    if (!(await perform.applyDraft(p.id))) return;
    notify("Draft applied. Review the tasks before sending for signatures.");
    close();
  };

  return (
    <Dialog open onClose={close} labelledBy="review-heading" className="w-[min(1120px,calc(100%-48px))] px-[30px] pb-6 pt-7 max-[690px]:w-[calc(100%-24px)] max-[690px]:p-[18px]">
      <DialogTitle id="review-heading" onClose={close} className="text-[25px]">
        AI draft result
      </DialogTitle>
      <p className="mb-6 text-[13px] text-ink-muted">Review the suggested tasks and assignments before using this draft.</p>

      <div className="grid grid-cols-[minmax(0,2.1fr)_minmax(255px,1fr)] items-stretch gap-[18px] max-[690px]:grid-cols-1">
        <section className="flex min-w-0 flex-col">
          <h3 className="mb-3 text-sm font-semibold">Draft based on your assignment and team profiles</h3>
          <div className="grid flex-1 grid-cols-2 gap-3 max-[440px]:grid-cols-1">
            {draft.tasks.map((t) => (
              <article key={t.id} className="flex min-h-[220px] min-w-0 flex-col rounded-[10px] border border-line bg-panel p-4">
                <div className="flex items-start justify-between gap-2">
                  <h4 className="break-words text-[15px] font-semibold leading-snug">{t.title}</h4>
                  <button type="button" className={btn.ghost} onClick={() => setEditing(t)} aria-label={`Edit ${t.title}`}>
                    Edit
                  </button>
                </div>
                <p className="mb-3.5 mt-1.5 text-xs leading-relaxed text-ink-muted">{t.description}</p>
                <div className="mb-1.5 text-xs font-semibold text-ink-soft">Completion criteria</div>
                <ul className="mb-3 grid gap-1">
                  {t.criteria.map((c) => (
                    <li key={c} className="flex items-baseline gap-1.5 text-xs leading-snug text-ink-soft">
                      <span className="size-2 shrink-0 rounded-[2px] border border-ink-dim" />
                      {c}
                    </li>
                  ))}
                </ul>
                <div className="mb-3 mt-auto flex flex-wrap gap-1.5 text-[11px] text-ink-muted">
                  <b className="font-semibold text-brand-ink">{t.points} points</b>·<span>{dueLabel(t.due, now)}</span>·<span>{t.hours ?? "?"} hours</span>
                </div>
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md bg-subcard py-0.5 pl-0.5 pr-2 text-[11px]">
                    <Avatar size="sm" name={memberName(p, t.assignee)} index={memberIndex(p, t.assignee)} />
                    {memberName(p, t.assignee)}
                  </span>
                  <span className="min-w-0 text-[10px] leading-snug text-ink-dim">{t.why}</span>
                </div>
              </article>
            ))}
          </div>
        </section>

        <aside className="flex min-w-0 flex-col rounded-[10px] border border-line bg-panel p-5">
          <h3 className="mb-2 text-xl font-semibold tracking-tight">Team balance</h3>
          <p className="mb-4 text-xs text-ink-muted" data-testid="draft-total">
            {totalPoints(draft.tasks)} points · {draft.approach === "even" ? "Even split" : "Match strengths"}
          </p>
          {p.members.map((m) => (
            <div key={m.wallet} className="my-3.5 grid grid-cols-[65px_minmax(0,1fr)_24px] items-center gap-2 text-xs text-ink-soft">
              <span className="truncate">{m.name}</span>
              <div role="progressbar" aria-label={`${m.name} assigned points`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={loads[m.wallet]} className="h-1.5 overflow-hidden rounded-lg bg-track">
                <div className={cn("h-full", loads[m.wallet] > limit ? "bg-warning" : "bg-brand-light")} style={{ width: `${Math.min(100, (loads[m.wallet] / limit) * 100)}%` }} />
              </div>
              <span className="text-right tabular-nums">{loads[m.wallet]}</span>
            </div>
          ))}
          <section className="my-6">
            <p className={cn(sectionLabel, "mb-2")}>{warnings.length ? "Warnings · review required" : "No warnings"}</p>
            {warnings.map((w) => (
              <p key={w} className="my-1.5 text-xs leading-relaxed text-warning-ink">
                ⚠ {w}
              </p>
            ))}
            {!warnings.length && <p className="text-xs text-success-ink">✓ Balanced and ready to use</p>}
          </section>

          <div className="mt-auto">
            <button type="button" className={cn(btn.secondary, "w-full")} aria-expanded={regenOpen} disabled={draft.regenerationsLeft === 0 || regenerating} onClick={() => setRegenOpen((v) => !v)}>
              {regenerating ? "Regenerating…" : <>Regenerate ({draft.regenerationsLeft} left) <span aria-hidden="true">⌄</span></>}
            </button>
            {regenOpen && (
              <div className="mt-2 grid gap-1 rounded-lg border border-line bg-subcard p-1.5">
                {(
                  [
                    ["even", "Balance more evenly"],
                    ["strengths", "Match strengths"],
                    ["fewer", "Fewer tasks"],
                  ] as const
                ).map(([mode, text]) => (
                  <button
                    key={mode}
                    type="button"
                    disabled={mode === "fewer" && draft.count <= minDraftCount(p.members.length, DRAFT_MIN)}
                    className="rounded-md p-2 text-left text-xs hover:bg-brand-soft disabled:opacity-40"
                    onClick={async () => {
                      setRegenOpen(false);
                      setRegenerating(true);
                      setRegenError(null);
                      try {
                        await actions.requestRegenerate(p.id, mode);
                      } catch (e) {
                        // On AI failure keep the current draft and only show the error (never replaced with a local result)
                        setRegenError((e as Error).message);
                      } finally {
                        setRegenerating(false);
                      }
                    }}
                  >
                    {text}
                  </button>
                ))}
              </div>
            )}
            <p className="mb-5 mt-2 text-[11px] leading-relaxed text-ink-muted">Balance more evenly / Match strengths / Fewer tasks</p>
            {regenError && (
              <p role="alert" className="-mt-3 mb-4 text-xs text-warning-ink">
                {regenError}
              </p>
            )}
            <button type="button" className={cn(btn.primary, "h-[42px] w-full")} onClick={use}>
              Use this draft
            </button>
          </div>
        </aside>
      </div>

      <div className="mt-5 flex items-center justify-between gap-4 max-[690px]:items-start">
        <p className="text-[11px] leading-relaxed text-ink-muted">
          AI suggests a draft. Your team makes the final decision by signing.
          <br />
          <span className="text-ink-dim">
            {draft.model
              ? `Generated by ${draft.model}${draft.edited ? " · edited by your team" : ""}. Not on-chain until your team signs.`
              : "Built from your brief and saved working styles."}
          </span>
        </p>
        <Link href={routes.draftSetup(p.id)} className={cn(btn.ghost, "whitespace-nowrap")}>
          ← Back to setup
        </Link>
      </div>

      {editing && (
        <TaskEditDialog
          key={editing.id}
          project={p}
          task={editing}
          heading="Edit suggested task"
          showHours
          onClose={() => setEditing(null)}
          onSave={(t) => {
            actions.saveDraftTask(p.id, t);
            setEditing(null);
          }}
        />
      )}
    </Dialog>
  );
}
