"use client";

// S8 / Draft with AI — setup. Modal over S7 → S9. Owner: D
// Service mode uses the server's AI API (/api/ai/draft); guest mode builds the draft from local rules (rules.ts generateDraft).

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, cn, input } from "@/components/ui/styles";
import { actions, DRAFT_MAX, DRAFT_MIN, isServiceSession, minDraftCount, routes, useDemo, type AiDraft, type DraftApproach } from "@/lib/app";

const SAMPLE_BRIEF = `Compare a business strategy using credible sources.
Submit a written report, a slide deck, and a 5-minute
team presentation with a rehearsal recording.`;

export function S08AiDraftSetup() {
  const { projectId } = useParams<{ projectId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  if (!project || project.status !== "agreement") return null;
  return <SetupForm projectId={project.id} previous={project.draft} memberCount={project.members.length} />;
}

function SetupForm({ projectId, previous, memberCount }: { projectId: string; previous: AiDraft | null; memberCount: number }) {
  const router = useRouter();
  const [brief, setBrief] = useState(previous?.brief ?? SAMPLE_BRIEF);
  // Every member needs at least one task, so the minimum count = team size
  const min = Math.min(DRAFT_MAX, minDraftCount(memberCount, DRAFT_MIN));
  const [count, setCount] = useState(Math.max(min, previous?.count ?? Math.min(DRAFT_MAX, Math.max(DRAFT_MIN, memberCount))));
  const [approach, setApproach] = useState<DraftApproach>(previous?.approach ?? "even");
  const [error, setError] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const service = isServiceSession();
  const close = () => router.push(routes.agreement(projectId));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brief.trim()) return setError("Please enter your assignment brief.");
    setGenerating(true);
    setError(null);
    try {
      await actions.requestDraft(projectId, { brief: brief.trim(), count, approach });
      router.push(routes.draftResult(projectId));
    } catch (err) {
      // Never fall back to a local template when the AI fails
      setError(`AI draft failed: ${(err as Error).message}`);
    } finally {
      setGenerating(false);
    }
  };

  return (
    <Dialog open onClose={close} labelledBy="draft-heading" className="w-[min(620px,calc(100%-32px))] px-[30px] pb-[26px] pt-7 max-[480px]:p-5">
      <form onSubmit={submit}>
        <DialogTitle id="draft-heading" onClose={close} className="text-2xl">
          Draft with AI
        </DialogTitle>
        <p className="mb-6 text-[13px] text-ink-muted">Start with your assignment. Your team has the final say.</p>

        <label htmlFor="assignment-brief" className="mb-2 block text-[13px] font-semibold">
          Paste your assignment brief
        </label>
        <textarea id="assignment-brief" required maxLength={10000} rows={4} value={brief} onChange={(e) => setBrief(e.target.value)} className={cn(input, "min-h-28 leading-relaxed")} />

        <div className="mt-6">
          <div id="task-count-label" className="mb-2 text-[13px] font-semibold">
            Number of tasks ({min}–{DRAFT_MAX})
          </div>
          <div role="group" aria-labelledby="task-count-label" className="flex items-center gap-3.5">
            <button type="button" aria-label="Decrease number of tasks" disabled={count <= min} onClick={() => setCount(count - 1)} className="grid h-[38px] w-[42px] place-items-center rounded-lg border border-line bg-subcard text-lg disabled:opacity-35">
              −
            </button>
            <output aria-live="polite" className="min-w-[30px] text-center text-[17px] font-semibold tabular-nums">
              {count}
            </output>
            <button type="button" aria-label="Increase number of tasks" disabled={count >= DRAFT_MAX} onClick={() => setCount(count + 1)} className="grid h-[38px] w-[42px] place-items-center rounded-lg border border-line bg-subcard text-lg disabled:opacity-35">
              +
            </button>
          </div>
        </div>

        <fieldset className="mt-6 min-w-0">
          <legend className="mb-2 text-[13px] font-semibold">Assignment approach</legend>
          <div className="grid grid-cols-2 gap-3">
            {(
              [
                ["even", "Even split"],
                ["strengths", "Match strengths"],
              ] as const
            ).map(([value, text]) => (
              <label key={value} className="relative cursor-pointer">
                <input type="radio" name="approach" value={value} checked={approach === value} onChange={() => setApproach(value)} className="peer absolute size-px opacity-0" />
                <span className="grid min-h-[42px] place-items-center rounded-lg border border-line bg-subcard px-2.5 text-center text-[13px] font-semibold text-ink-muted peer-checked:border-brand peer-checked:bg-brand-soft peer-checked:text-brand-ink peer-focus-visible:outline-2 peer-focus-visible:outline-brand-light">
                  {text}
                </span>
              </label>
            ))}
          </div>
        </fieldset>

        <p className="mb-1 mt-5 text-xs leading-relaxed text-ink-muted">Your brief and teammates’ working styles are sent to an AI service when connected.</p>
        <p className="text-[11px] leading-relaxed text-ink-dim">
          {service
            ? "Sent to the AI service without names or wallet addresses. The result is only a draft until your team signs."
            : "The draft is built from your brief and saved working styles."}
        </p>
        {error && (
          <p role="alert" className="mt-3 text-xs text-warning-ink">
            {error}
          </p>
        )}
        <div className="mt-[30px] flex items-center justify-between gap-2.5">
          <button type="button" className={cn(btn.secondary, "min-w-[120px]")} onClick={close}>
            Cancel
          </button>
          <button type="submit" disabled={generating} className={cn(btn.primary, "h-[42px] min-w-[220px] max-[480px]:min-w-0 max-[480px]:flex-1")}>
            {generating ? "Generating… (up to a minute)" : "Generate draft"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
