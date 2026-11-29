"use client";

// Add/edit task modal (shared by the S7 agreement and S9 AI draft). Owner: D

import { useState } from "react";

import { Dialog, DialogTitle } from "@/components/ui/Dialog";
import { btn, cn, input, label } from "@/components/ui/styles";
import type { Project, Task } from "@/lib/app";

interface Props {
  project: Project;
  task: Task;
  heading: string;
  showHours?: boolean;
  onSave: (task: Task) => void;
  onDelete?: () => void;
  onClose: () => void;
}

/** Remounted with a key each time it opens so the initial values are fresh */
export function TaskEditDialog({ project, task, heading, showHours, onSave, onDelete, onClose }: Props) {
  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description);
  const [criteria, setCriteria] = useState(task.criteria.join("\n"));
  const [assignee, setAssignee] = useState(task.assignee ?? "");
  const [points, setPoints] = useState(String(task.points));
  const [due, setDue] = useState(task.due);
  const [hours, setHours] = useState(String(task.hours ?? 4));
  const [error, setError] = useState<string | null>(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const items = criteria.split(/[\n;]+/).map((c) => c.trim()).filter(Boolean);
    const pts = Number(points);
    if (!title.trim() || !description.trim() || !items.length) return setError("Fill in the name, description, and at least one completion criterion.");
    if (!Number.isInteger(pts) || pts < 1 || pts > 100) return setError("Points must be a whole number from 1 to 100.");
    if (!due) return setError("Pick a due date.");
    onSave({
      ...task,
      title: title.trim(),
      description: description.trim(),
      criteria: items,
      assignee: assignee || null,
      points: pts,
      due,
      hours: showHours ? Math.max(1, Number(hours) || 1) : task.hours,
    });
  };

  return (
    <Dialog open onClose={onClose} labelledBy="task-edit-title" className="w-[min(550px,calc(100%-32px))]">
      <form onSubmit={submit}>
        <DialogTitle id="task-edit-title" onClose={onClose}>
          {heading}
        </DialogTitle>
        <div className="grid gap-3">
          <div>
            <label htmlFor="task-name" className={label}>
              Task name
            </label>
            <input id="task-name" required maxLength={100} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Research" className={input} />
          </div>
          <div>
            <label htmlFor="task-description" className={label}>
              Description
            </label>
            <textarea id="task-description" required value={description} onChange={(e) => setDescription(e.target.value)} className={cn(input, "min-h-[70px]")} />
          </div>
          <div>
            <label htmlFor="task-criteria" className={label}>
              Completion criteria (one per line)
            </label>
            <textarea id="task-criteria" required value={criteria} onChange={(e) => setCriteria(e.target.value)} className={cn(input, "min-h-[70px]")} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="task-assignee" className={label}>
                Assignee
              </label>
              <select id="task-assignee" value={assignee} onChange={(e) => setAssignee(e.target.value)} className={input}>
                <option value="">Unassigned</option>
                {project.members.map((m) => (
                  <option key={m.wallet} value={m.wallet}>
                    {m.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="task-points" className={label}>
                Points
              </label>
              <input id="task-points" type="number" min={1} max={100} step={1} required value={points} onChange={(e) => setPoints(e.target.value)} className={input} />
            </div>
            <div>
              <label htmlFor="task-due" className={label}>
                Due date
              </label>
              <input id="task-due" type="date" required value={due} onChange={(e) => setDue(e.target.value)} className={cn(input, "[color-scheme:dark]")} />
            </div>
            {showHours && (
              <div>
                <label htmlFor="task-hours" className={label}>
                  Estimated hours
                </label>
                <input id="task-hours" type="number" min={1} max={100} value={hours} onChange={(e) => setHours(e.target.value)} className={input} />
              </div>
            )}
          </div>
        </div>
        {error && (
          <p role="alert" className="mt-3 text-xs text-danger-ink">
            {error}
          </p>
        )}
        <div className="mt-5 flex flex-wrap justify-end gap-2.5">
          {onDelete && (
            <button type="button" className="mr-auto text-[13px] text-danger-ink hover:underline" onClick={onDelete}>
              Delete task
            </button>
          )}
          <button type="button" className={btn.secondary} onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className={btn.primary}>
            Save task
          </button>
        </div>
      </form>
    </Dialog>
  );
}
