"use client";

// S13 / Review submission. Review a teammate's work against the completion criteria and approve or reject. Done at 2/3 approval. Owner: D

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { memberIndex } from "@/components/project/ProjectGate";
import { Avatar } from "@/components/ui/Badges";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, cn, input, label } from "@/components/ui/styles";
import {
  approvalCount,
  boardRoute,
  formatDateTime,
  memberName,
  ME,
  notify,
  requiredApprovals,
  reviewersOf,
  useDemo,
  type Project,
  type Task,
  perform,
} from "@/lib/app";

type Outcome = { kind: "approved" | "done" | "rejected"; text: string } | null;

export function S13ReviewSubmission() {
  const { projectId, taskId } = useParams<{ projectId: string; taskId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  const task = project?.tasks.find((t) => t.id === taskId);
  if (!project || !task || (project.status !== "active" && project.status !== "cleanup")) return null;
  return <ReviewDialog key={task.id} project={project} task={task} />;
}

function ReviewDialog({ project: p, task: t }: { project: Project; task: Task }) {
  const router = useRouter();
  const [checked, setChecked] = useState<number[]>([]);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome>(null);
  const close = () => router.push(boardRoute(p));

  const need = requiredApprovals(p);
  const approvals = approvalCount(t);
  const reviewers = reviewersOf(p, t);
  const mine = t.assignee === ME.wallet;
  const reviewed = t.reviews.some((r) => r.reviewer === ME.wallet);
  const canReview = !mine && t.status === "review" && !reviewed && !outcome;
  const s = t.submission;

  const approve = async () => {
    if (checked.length !== t.criteria.length) return setError("Check all agreed criteria before approving.");
    const willComplete = approvals + 1 >= need;
    if (!(await perform.reviewTask(p.id, t.id, "approved", ""))) return;
    setOutcome(willComplete ? { kind: "done", text: "Threshold met — the task is done and its refund is confirmed." } : { kind: "approved", text: "Approval recorded. Waiting for the other reviewers." });
    notify(willComplete ? `${t.title} approved and completed.` : "Approval recorded.");
  };

  const reject = async () => {
    if (!reason.trim()) return setError("Add a rejection reason before rejecting.");
    if (!(await perform.reviewTask(p.id, t.id, "rejected", reason))) return;
    setOutcome({ kind: "rejected", text: `Changes requested. ${memberName(p, t.assignee)} can revise and resubmit.` });
    notify("Changes requested.");
  };

  return (
    <Dialog open onClose={close} labelledBy="review-title" className="w-[min(960px,calc(100vw-48px))] p-0 max-[800px]:w-[calc(100vw-24px)]">
      <div className="px-7 pb-[30px] pt-[26px] max-[800px]:p-5">
        <div className="mb-5 flex items-center gap-3">
          <p className="text-[19px] font-semibold tracking-tight">Review submission</p>
          <button type="button" className={cn(btn.icon, "ml-auto")} onClick={close} aria-label="Close">
            <Icon name="x" className="size-[18px]" />
          </button>
        </div>
        <span className={cn("mb-3.5 inline-flex h-7 items-center rounded-lg px-3 text-xs font-semibold", t.status === "done" ? "bg-success-soft text-success-ink" : t.status === "review" ? "bg-warning-soft text-warning-ink" : "bg-subcard text-ink-soft")}>
          {t.status === "done" ? "Approved" : t.status === "review" ? "In review" : "Changes requested"}
        </span>
        <h2 id="review-title" className="mb-2 text-[22px] font-extrabold tracking-tight">
          {t.title}
        </h2>
        <p className="mb-[18px] text-[13px] leading-relaxed text-ink-muted">
          <strong className="font-semibold text-ink">Submitted by {memberName(p, t.assignee)}</strong> · {t.points} points · Reviewing as {memberName(p, ME.wallet)}
        </p>

        <section className="min-w-0 rounded-[14px] border border-line bg-panel p-4">
          <p className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-ink-dim">Submitted work</p>
          {/* Submission summary: what was done (work note) */}
          <div className="mb-3.5 rounded-xl border border-line bg-subcard p-5">
            <h3 className="mb-1 text-[22px] font-bold tracking-tight">{t.title}</h3>
            <p className="mb-4 text-xs text-ink-muted">{s ? `Submitted by ${memberName(p, t.assignee)} · ${formatDateTime(s.at)}` : "No submission yet"}</p>
            <strong className="mb-1.5 block text-xs text-ink-soft">What was done</strong>
            <p className="whitespace-pre-wrap text-sm leading-relaxed text-ink">{s?.note || "No description was provided."}</p>
          </div>
          <div className="grid gap-3.5">
            <div>
              <strong className="mb-1.5 block text-xs text-ink-soft">Evidence link</strong>
              {s?.url ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-[13px] text-brand-ink hover:underline">
                  {s.url.replace(/^https?:\/\//, "")} ↗
                </a>
              ) : (
                <span className="text-[13px] text-ink-muted">—</span>
              )}
            </div>
            {s?.fileName && (
              <div>
                <strong className="mb-1.5 block text-xs text-ink-soft">Attachment</strong>
                <AttachmentRow projectId={p.id} taskId={t.id} submission={s} />
              </div>
            )}
          </div>
        </section>

        <div className="mt-5 grid grid-cols-2 items-start gap-4 max-[800px]:grid-cols-1">
          <section className="min-w-0 rounded-[14px] border border-line bg-panel p-4">
            <h4 className="mb-3.5 text-base font-extrabold">Does this meet the agreed criteria?</h4>
            <div className="mb-4 grid gap-2.5">
              {t.criteria.map((c, i) => (
                <label key={c} className="flex items-start gap-2.5 text-sm leading-snug text-ink-soft">
                  <input
                    type="checkbox"
                    disabled={!canReview}
                    checked={checked.includes(i)}
                    onChange={(e) => {
                      setChecked(e.target.checked ? [...checked, i] : checked.filter((x) => x !== i));
                      setError(null);
                    }}
                    className="mt-0.5 accent-brand"
                  />
                  {c}
                </label>
              ))}
            </div>
            <label htmlFor="reject-reason" className={label}>
              Rejection reason (required if rejecting)
            </label>
            <textarea
              id="reject-reason"
              disabled={!canReview}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value);
                setError(null);
              }}
              placeholder="Explain which agreed criterion is missing."
              className={cn(input, "min-h-[94px] resize-y")}
            />
            {error && (
              <p role="alert" className="mt-2 text-xs text-danger-ink">
                {error}
              </p>
            )}
            <div className="mt-3.5 grid grid-cols-2 gap-2.5">
              <button type="button" className={cn(btn.secondary, "h-11 font-bold")} disabled={!canReview} onClick={reject}>
                Reject
              </button>
              <button type="button" className={cn(btn.primary, "h-11 font-bold")} disabled={!canReview} onClick={approve}>
                Approve
              </button>
            </div>
            {outcome ? (
              <p className={cn("mt-3 text-[13px] leading-relaxed", outcome.kind === "rejected" ? "text-warning-ink" : "text-success-ink")}>{outcome.text}</p>
            ) : (
              <p className="mt-3 text-xs leading-relaxed text-ink-muted">
                {mine ? "You can’t review your own task." : reviewed ? "You already reviewed this submission." : t.status !== "review" ? "This task isn’t waiting for review." : "Review after checking the submitted work."}
              </p>
            )}
            {outcome && (
              <button type="button" className={cn(btn.secondary, "mt-3 w-full")} onClick={close}>
                Back to board
              </button>
            )}
          </section>

          <div className="grid gap-4">
            <section className="rounded-[14px] border border-line bg-panel p-4">
              <h4 className="mb-3.5 text-base font-extrabold">Reviewer status</h4>
              <div className="grid gap-3">
                {reviewers.map((m) => {
                  const r = t.reviews.find((x) => x.reviewer === m.wallet);
                  const status = r ? r.decision : m.wallet === ME.wallet && canReview ? "reviewing" : t.status === "done" ? "skipped" : "pending";
                  return (
                    <div key={m.wallet} className="flex items-center gap-2.5">
                      <Avatar name={m.name} index={memberIndex(p, m.wallet)} />
                      <div className="min-w-0">
                        <div className="text-[13px] font-semibold">{m.name}</div>
                        <div className="text-[11px] text-ink-dim">{m.wallet === ME.wallet ? "You · current reviewer" : "Reviewer"}</div>
                      </div>
                      <span
                        className={cn(
                          "ml-auto inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-[11px] font-bold capitalize",
                          status === "approved" && "bg-success-soft text-success-ink",
                          status === "rejected" && "bg-danger-soft text-danger-ink",
                          status === "reviewing" && "bg-warning-soft text-warning-ink",
                          (status === "pending" || status === "skipped") && "bg-subcard text-ink-soft",
                        )}
                      >
                        <span className="size-[7px] rounded-full bg-current" />
                        {status === "skipped" ? "Not needed" : status}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-[14px] border border-line bg-panel p-4">
              <h4 className="mb-3.5 text-base font-extrabold">Results</h4>
              <div className="grid grid-cols-3 gap-2">
                <ResultBox tone="from-info to-brand" num={String(approvals)} label="Confirmed" sub="Current approvals" />
                <ResultBox tone="from-warning to-danger" num={String(t.reviews.filter((r) => r.decision === "rejected").length)} label="Rejected" sub="Current rejections" />
                <ResultBox tone="from-subcard to-panel" num={`${need}/${reviewers.length}`} label="Threshold" sub="Needed to pass" />
              </div>
              <div className="mt-2.5">
                <div className="mb-2 flex items-center justify-between gap-2 text-xs text-ink-muted">
                  <span data-testid="review-progress">
                    {Math.min(approvals, need)} of {need} required approvals received
                  </span>
                  <span>{t.status === "done" ? "Threshold met" : t.status === "review" ? "Pending" : "Changes requested"}</span>
                </div>
                <div className="h-2 overflow-hidden rounded-full bg-track">
                  <div className="h-full bg-linear-to-r from-info to-brand" style={{ width: `${Math.min(100, (approvals / need) * 100)}%` }} />
                </div>
              </div>
            </section>
          </div>
        </div>
      </div>
    </Dialog>
  );
}

function ResultBox({ tone, num, label: text, sub }: { tone: string; num: string; label: string; sub: string }) {
  return (
    <div className={cn("flex min-h-[92px] min-w-0 flex-col justify-between rounded-[14px] bg-linear-to-br p-3 text-white shadow-lg", tone)}>
      <div className="text-[30px] font-black leading-none tracking-tight">{num}</div>
      <div>
        <div className="text-xs font-extrabold">{text}</div>
        <div className="text-[10px] leading-snug opacity-85">{sub}</div>
      </div>
    </div>
  );
}

/** Attachment name + download (when stored on the server) */
function AttachmentRow({ projectId, taskId, submission: s }: { projectId: string; taskId: string; submission: NonNullable<Task["submission"]> }) {
  const href = perform.submissionFileUrl(projectId, taskId, s);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-subcard px-3 py-2.5">
      <span className="min-w-0 break-all text-[13px] text-ink-soft">{s.fileName}</span>
      {href ? (
        <a href={href} download={s.fileName ?? undefined} className={btn.secondary}>
          Download
        </a>
      ) : (
        <span className="text-[11px] text-ink-dim">File not stored</span>
      )}
    </div>
  );
}
