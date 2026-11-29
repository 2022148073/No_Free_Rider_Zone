"use client";

// S12 / Task detail and submission. Modal over the board (S11, S14). Start and submit my tasks, view others' tasks. Owner: D

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useRef, useState } from "react";

import { DemoBar, TaskStatusPill } from "@/components/ui/Badges";
import { Dialog } from "@/components/ui/Dialog";
import { Icon } from "@/components/ui/Icon";
import { btn, cn, input, label } from "@/components/ui/styles";
import {
  actions,
  approvalCount,
  boardRoute,
  canTakeOver,
  formatDateTime,
  memberName,
  ME,
  needsMyReview,
  notify,
  requiredApprovals,
  routes,
  taskValues,
  usdc,
  useDemo,
  type Project,
  type Task,
  perform,
  isServiceSession,
} from "@/lib/app";

export function S12TaskSubmission() {
  const { projectId, taskId } = useParams<{ projectId: string; taskId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  const task = project?.tasks.find((t) => t.id === taskId);
  if (!project || !task || (project.status !== "active" && project.status !== "cleanup")) return null;
  return <TaskDialog key={`${task.id}-${task.status}`} project={project} task={task} />;
}

function TaskDialog({ project: p, task: t }: { project: Project; task: Task }) {
  const router = useRouter();
  const close = () => router.push(boardRoute(p));
  const mine = t.assignee === ME.wallet;
  const value = taskValues(p)[t.id] ?? 0;

  return (
    <Dialog open onClose={close} labelledBy="task-title" className="w-[min(650px,calc(100%-32px))] px-7 py-[26px] max-[520px]:p-5">
      <div className="mb-3.5 flex items-center justify-between gap-2.5">
        <p className="text-[19px] font-semibold tracking-tight max-[520px]:text-base">{mine ? "Task detail and submission" : "Task detail"}</p>
        <button type="button" className={btn.icon} onClick={close} aria-label="Close">
          <Icon name="x" className="size-[18px]" />
        </button>
      </div>
      <div className="mb-3 mt-4 flex items-center justify-between gap-3">
        <h2 id="task-title" className="min-w-0 break-words text-[26px] font-bold tracking-tight max-[520px]:text-[22px]">
          {t.title}
        </h2>
        <TaskStatusPill status={t.status} />
      </div>
      <p className="mb-1 text-[13px] text-ink-muted">
        {memberName(p, t.assignee)}
        {mine && " · You"} · {t.points} points · {usdc(value)}
        {t.originalAssignee && ` · taken over from ${memberName(p, t.originalAssignee)}`}
      </p>
      <p className="mb-5 text-sm leading-relaxed text-ink-muted">{t.description}</p>

      {mine && t.status === "progress" ? (
        <SubmissionForm project={p} task={t} onDone={close} />
      ) : (
        <ReadOnly project={p} task={t} mine={mine} />
      )}
    </Dialog>
  );
}

function SubmissionForm({ project: p, task: t, onDone }: { project: Project; task: Task; onDone: () => void }) {
  const [checked, setChecked] = useState<number[]>([]);
  const [url, setUrl] = useState("");
  const [note, setNote] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const pick = (f: File | undefined) => {
    if (!f) return;
    if (isServiceSession() && f.size > 5 * 1024 * 1024) return setError("Files must be 5 MB or smaller.");
    setFileName(f.name);
    setFile(f);
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!url.trim() && !fileName) return setError("Add an evidence link or attach a file before submitting.");
    if (url.trim() && !/^https?:\/\/\S+$/i.test(url.trim())) return setError("Enter a valid HTTP or HTTPS evidence link.");
    if (checked.length !== t.criteria.length) return setError("Confirm all completion criteria before submitting.");
    if (!(await perform.submitTask(p.id, t.id, { checked, url: url.trim(), note: note.trim(), fileName }, file))) return;
    notify("Task submitted for team review.");
    onDone();
  };

  return (
    <form onSubmit={submit} className="grid gap-[17px]">
      {t.feedback && (
        <p className="rounded-lg border border-warning-soft bg-warning-soft/50 p-3 text-[13px] leading-relaxed text-warning-ink">
          <strong className="font-semibold">Changes requested:</strong> {t.feedback}
        </p>
      )}
      <fieldset className="grid gap-2.5">
        <legend className="mb-3 text-sm font-semibold">Completion criteria</legend>
        {t.criteria.map((c, i) => (
          <label key={c} className="flex cursor-pointer items-center gap-2.5 text-[13px] text-ink-soft">
            <input
              type="checkbox"
              checked={checked.includes(i)}
              onChange={(e) => setChecked(e.target.checked ? [...checked, i] : checked.filter((x) => x !== i))}
              className="size-4 accent-brand"
            />
            {c}
          </label>
        ))}
      </fieldset>
      <div>
        <label htmlFor="evidence-url" className={label}>
          Evidence link URL
        </label>
        <input id="evidence-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.example/report" className={cn(input, "bg-panel")} />
      </div>
      <div>
        <label htmlFor="evidence-file" className={label}>
          File attachment (optional)
        </label>
        <label
          className={cn(
            "relative flex min-h-[66px] cursor-pointer items-center justify-center gap-2.5 rounded-lg border border-dashed p-3 text-center text-[13px] text-ink-muted focus-within:outline-2 focus-within:outline-brand",
            drag ? "border-brand bg-brand-soft" : "border-line-strong bg-subcard hover:border-brand hover:bg-brand-soft",
          )}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            pick(e.dataTransfer.files[0]);
          }}
        >
          <Icon name="upload" className="text-brand-light" />
          <span>
            Drop a file here or <b className="font-semibold text-brand-ink">browse</b>
          </span>
          <input ref={fileRef} id="evidence-file" type="file" className="absolute size-px opacity-0" onChange={(e) => pick(e.target.files?.[0])} />
        </label>
        {fileName && (
          <div className="mt-2 flex items-center justify-between gap-2.5 rounded-lg bg-panel px-3 py-2 text-xs text-ink-soft">
            <span className="break-all">{fileName}</span>
            <button
              type="button"
              aria-label="Remove attachment"
              className="text-lg text-ink-muted"
              onClick={() => {
                setFileName(null);
                setFile(null);
                if (fileRef.current) fileRef.current.value = "";
              }}
            >
              ×
            </button>
          </div>
        )}
        <p className="mt-1.5 text-[11px] text-ink-dim">Files up to 5 MB.</p>
      </div>
      <div>
        <label htmlFor="evidence-note" className={label}>
          One-line note
        </label>
        <input id="evidence-note" type="text" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Report is ready for team review." className={cn(input, "bg-panel")} />
      </div>
      <Flow project={p} task={t} />
      {error && (
        <p role="alert" className="text-xs text-danger-ink">
          {error}
        </p>
      )}
      <button type="submit" className={cn(btn.primary, "min-h-11 w-full text-sm")}>
        Submit
      </button>
      <p className="-mt-2 text-[11px] leading-relaxed text-ink-muted">Your teammates review the agreed completion criteria.</p>
    </form>
  );
}

function Flow({ project: p, task: t }: { project: Project; task: Task }) {
  const steps = [
    ["Submitted", t.status === "progress"],
    [`In review (${approvalCount(t)}/${requiredApprovals(p)})`, t.status === "review"],
    ["Done", t.status === "done"],
  ] as const;
  return (
    <div className="rounded-lg border border-line bg-panel px-3.5 py-3">
      <span className="mb-2 block text-[11px] text-ink-muted">After submission</span>
      <div className="flex flex-wrap items-center gap-2 text-xs text-ink-muted">
        {steps.map(([text, current], i) => (
          <span key={text} className="flex items-center gap-2">
            {i > 0 && <Icon name="arrow" className="size-3.5" />}
            <span className={current ? "font-semibold text-brand-ink" : undefined}>{text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

function ReadOnly({ project: p, task: t, mine }: { project: Project; task: Task; mine: boolean }) {
  const s = t.submission;
  const myReview = t.reviews.find((r) => r.reviewer === ME.wallet);
  return (
    <div className="grid gap-4">
      <div>
        <strong className="text-sm font-semibold">Completion criteria</strong>
        <ul className="mt-2.5 grid gap-2 text-[13px] text-ink-soft">
          {t.criteria.map((c, i) => (
            <li key={c} className="flex items-center gap-2.5">
              <span className={cn("grid size-4 place-items-center rounded-[3px] border text-[10px]", s?.checked.includes(i) ? "border-brand bg-brand text-white" : "border-ink-dim")}>
                {s?.checked.includes(i) ? "✓" : ""}
              </span>
              {c}
            </li>
          ))}
        </ul>
      </div>

      {s && (
        <div className="grid gap-2 rounded-lg border border-line bg-panel p-3.5 text-[13px]">
          <p className="text-[11px] text-ink-muted">Submitted {formatDateTime(s.at)}</p>
          {s.url && (
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="break-all text-brand-ink hover:underline">
              {s.url.replace(/^https?:\/\//, "")} ↗
            </a>
          )}
          {s.fileName && <FileLink projectId={p.id} taskId={t.id} submission={s} />}
          {s.note && <p className="text-ink-muted">“{s.note}”</p>}
        </div>
      )}

      {t.status !== "ready" && <Flow project={p} task={t} />}

      {mine && t.status === "ready" && (
        <button
          type="button"
          className={cn(btn.primary, "min-h-11 w-full")}
          onClick={() => {
            actions.startTask(p.id, t.id);
            notify("Task started.");
          }}
        >
          Start task
        </button>
      )}

      {mine && t.status === "review" && (
        <DemoBar note="Teammates review from their own accounts.">
          <button
            type="button"
            className={btn.secondary}
            onClick={() => {
              actions.simulateReviews(p.id, t.id);
              notify("Teammates approved your submission.");
            }}
          >
            Simulate teammate reviews
          </button>
        </DemoBar>
      )}

      {t.status === "done" && (
        <p className="text-[13px] text-success-ink">
          Approved by {t.approvedBy.map((w) => memberName(p, w)).join(", ") || "the team"}
          {t.doneAt && ` · ${formatDateTime(t.doneAt)}`}
        </p>
      )}

      {needsMyReview(t, ME.wallet) && (
        <Link href={routes.review(p.id, t.id)} className={cn(btn.primary, "min-h-11 w-full")}>
          Review submission
        </Link>
      )}
      {myReview && t.status === "review" && <p className="text-[13px] text-brand-ink">You approved this submission. Waiting for other reviewers.</p>}

      {canTakeOver(p, t, ME.wallet) && (
        <Link href={routes.cleanup(p.id)} className={cn(btn.secondary, "w-full")}>
          Available to take over — open cleanup board
        </Link>
      )}
      {!mine && !s && t.status !== "done" && !canTakeOver(p, t, ME.wallet) && (
        <p className="text-xs text-ink-muted">This preview does not send transactions or release deposits.</p>
      )}
    </div>
  );
}

/** Submission attachment (a download link if stored on the server) */
function FileLink({ projectId, taskId, submission: s }: { projectId: string; taskId: string; submission: NonNullable<Task["submission"]> }) {
  const href = perform.submissionFileUrl(projectId, taskId, s);
  return href ? (
    <a href={href} download={s.fileName ?? undefined} className="break-all text-brand-ink hover:underline">
      📎 {s.fileName} · Download
    </a>
  ) : (
    <p className="text-ink-soft">📎 {s.fileName}</p>
  );
}
