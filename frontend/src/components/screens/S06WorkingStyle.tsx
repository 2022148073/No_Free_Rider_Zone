"use client";

// S6 / My working style. Modal over S5. Used by the AI draft's "Match strengths" (S8). Owner: C

import { useParams, useRouter } from "next/navigation";
import { useState } from "react";

import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, cn, input, label } from "@/components/ui/styles";
import { actions, ME, notify, ROLES, routes, useDemo, type Role, type WorkingStyle } from "@/lib/app";

const DEFAULT_STYLE: WorkingStyle = { good: ["Writing", "Coordination"], avoid: ["Coding"], hours: 6, busyStart: "", busyEnd: "", notes: "" };

export function S06WorkingStyle() {
  const { projectId } = useParams<{ projectId: string }>();
  const state = useDemo();
  const project = state?.projects.find((p) => p.id === projectId);
  const me = project?.members.find((m) => m.wallet === ME.wallet);
  if (!project || !me || project.status !== "recruiting") return null;
  return <StyleForm projectId={project.id} initial={me.workingStyle ?? DEFAULT_STYLE} />;
}

function StyleForm({ projectId, initial }: { projectId: string; initial: WorkingStyle }) {
  const router = useRouter();
  const [style, setStyle] = useState<WorkingStyle>(initial);
  const [error, setError] = useState<string | null>(null);
  const close = () => router.push(routes.waiting(projectId));

  /** The same role cannot be in both good and avoid */
  const toggle = (group: "good" | "avoid", role: Role) => {
    const other = group === "good" ? "avoid" : "good";
    const on = style[group].includes(role);
    setStyle({
      ...style,
      [group]: on ? style[group].filter((r) => r !== role) : [...style[group], role],
      [other]: on ? style[other] : style[other].filter((r) => r !== role),
    });
  };

  const save = (e: React.FormEvent) => {
    e.preventDefault();
    if (Boolean(style.busyStart) !== Boolean(style.busyEnd)) return setError("Please enter both a start and an end date, or leave both blank.");
    if (style.busyStart && style.busyEnd && style.busyStart > style.busyEnd) return setError("End date must be on or after the start date.");
    actions.saveWorkingStyle(projectId, { ...style, notes: style.notes.trim() });
    notify("Working style saved.");
    close();
  };

  const hoursText = style.hours >= 20 ? "20+ hours" : style.hours === 1 ? "1 hour" : `${style.hours} hours`;

  return (
    <Dialog open onClose={close} labelledBy="style-title" className="w-[min(720px,calc(100%-40px))] px-8 pb-7 pt-[30px] max-[560px]:px-[18px] max-[560px]:py-[22px]">
      <form onSubmit={save} noValidate>
        <DialogTitle id="style-title" onClose={close} className="text-[26px]">
          My working style
        </DialogTitle>
        <p className="mb-[26px] text-[13px] text-ink-muted">Optional · Help your team assign work fairly.</p>

        {(["good", "avoid"] as const).map((group) => (
          <fieldset key={group} className="mb-6 min-w-0">
            <legend className="mb-2.5 text-[13px] font-semibold">{group === "good" ? "Roles I’m good at" : "Roles I’d rather avoid"}</legend>
            <div className="flex flex-wrap gap-2">
              {ROLES.map((role) => {
                const pressed = style[group].includes(role);
                return (
                  <button
                    key={role}
                    type="button"
                    aria-pressed={pressed}
                    onClick={() => toggle(group, role)}
                    className={cn(
                      "min-h-8 rounded-[7px] border px-3 py-1.5 text-xs transition",
                      pressed ? "border-brand bg-brand-soft font-semibold text-brand-ink" : "border-line bg-subcard text-ink-soft hover:bg-input",
                    )}
                  >
                    {role}
                  </button>
                );
              })}
            </div>
          </fieldset>
        ))}

        <fieldset className="mb-6">
          <div className="mb-2.5 flex items-center justify-between gap-3">
            <label htmlFor="hours" className="text-[13px] font-semibold">
              Hours available per week
            </label>
            <output htmlFor="hours" className="whitespace-nowrap text-[13px] font-semibold text-brand-ink">
              {hoursText}
            </output>
          </div>
          <input id="hours" type="range" min={0} max={20} step={1} value={style.hours} onChange={(e) => setStyle({ ...style, hours: Number(e.target.value) })} className="w-full accent-brand" />
          <div className="mt-1 flex justify-between text-[11px] text-ink-dim">
            <span>0</span>
            <span>20+ hours</span>
          </div>
        </fieldset>

        <div className="mb-5">
          <span className={label} id="busy-label">
            Busy periods (optional)
          </span>
          <div role="group" aria-labelledby="busy-label" className="flex items-center gap-2.5">
            <input type="date" aria-label="Start date" value={style.busyStart} onChange={(e) => { setStyle({ ...style, busyStart: e.target.value }); setError(null); }} className={cn(input, "[color-scheme:dark]")} />
            <span className="text-ink-dim">—</span>
            <input type="date" aria-label="End date" value={style.busyEnd} onChange={(e) => { setStyle({ ...style, busyEnd: e.target.value }); setError(null); }} className={cn(input, "[color-scheme:dark]")} />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger-ink">
              {error}
            </p>
          )}
        </div>

        <div className="mb-5">
          <label htmlFor="style-notes" className={label}>
            Notes (optional)
          </label>
          <input id="style-notes" value={style.notes} onChange={(e) => setStyle({ ...style, notes: e.target.value })} placeholder="I can coordinate the final report." className={input} />
        </div>

        <footer className="mt-6 flex items-center justify-between gap-4">
          <p className="text-[11px] text-ink-muted">Only teammates in this project can see this</p>
          <button type="submit" className={cn(btn.primary, "h-[42px] w-36")}>
            Save
          </button>
        </footer>
      </form>
    </Dialog>
  );
}
