// AI draft request/response validation (pure functions, unit tested). Owner: C
// Never silently fixes points — rule violations are rejected and generate.ts retries once.

import {
  AI_LIMITS,
  AI_ROLES,
  type AiDraftRequest,
  type AiDraftTask,
  type AiMemberInput,
  type AiRole,
} from "./contract";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MEMBER_ID_RE = /^m[1-6]$/;

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** YYYY-MM-DD format and a real calendar date */
export function isValidDate(s: unknown): s is string {
  if (typeof s !== "string" || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function str(v: unknown, field: string, max: number, required: boolean): Result<string> {
  if (typeof v !== "string") return { ok: false, error: `${field} must be a string` };
  const s = v.trim();
  if (required && !s) return { ok: false, error: `${field} is required` };
  if (s.length > max) return { ok: false, error: `${field} is too long (max ${max})` };
  return { ok: true, value: s };
}

function roles(v: unknown, field: string): Result<AiRole[]> {
  if (!Array.isArray(v)) return { ok: false, error: `${field} must be an array` };
  const out: AiRole[] = [];
  for (const r of v) {
    if (!AI_ROLES.includes(r as AiRole)) return { ok: false, error: `${field} has an unknown role` };
    if (!out.includes(r as AiRole)) out.push(r as AiRole);
  }
  return { ok: true, value: out };
}

function member(v: unknown, i: number): Result<AiMemberInput> {
  const at = `members[${i}]`;
  if (!isObject(v)) return { ok: false, error: `${at} must be an object` };
  if (typeof v.id !== "string" || !MEMBER_ID_RE.test(v.id)) return { ok: false, error: `${at}.id must be an alias m1~m6` };
  const good = roles(v.good, `${at}.good`);
  if (!good.ok) return good;
  const avoid = roles(v.avoid, `${at}.avoid`);
  if (!avoid.ok) return avoid;
  if (typeof v.hours !== "number" || !Number.isFinite(v.hours) || v.hours < 0 || v.hours > AI_LIMITS.maxHoursPerWeek) {
    return { ok: false, error: `${at}.hours must be 0~${AI_LIMITS.maxHoursPerWeek}` };
  }
  const busyStart = v.busyStart ?? "";
  const busyEnd = v.busyEnd ?? "";
  for (const [k, d] of [["busyStart", busyStart], ["busyEnd", busyEnd]] as const) {
    if (d !== "" && !isValidDate(d)) return { ok: false, error: `${at}.${k} must be YYYY-MM-DD or empty` };
  }
  if (busyStart && busyEnd && (busyStart as string) > (busyEnd as string)) return { ok: false, error: `${at} busy period is reversed` };
  const notes = str(v.notes ?? "", `${at}.notes`, AI_LIMITS.notesMax, false);
  if (!notes.ok) return notes;
  return {
    ok: true,
    value: { id: v.id, good: good.value, avoid: avoid.value, hours: v.hours, busyStart: busyStart as string, busyEnd: busyEnd as string, notes: notes.value },
  };
}

/** Validates the POST /api/ai/draft body */
export function validateDraftRequest(body: unknown): Result<AiDraftRequest> {
  if (!isObject(body)) return { ok: false, error: "body must be an object" };
  const p = body.project;
  if (!isObject(p)) return { ok: false, error: "project is required" };
  const name = str(p.name, "project.name", AI_LIMITS.nameMax, true);
  if (!name.ok) return name;
  const description = str(p.description ?? "", "project.description", AI_LIMITS.descriptionMax, false);
  if (!description.ok) return description;
  const brief = str(p.brief, "project.brief", AI_LIMITS.briefMax, true);
  if (!brief.ok) return brief;
  if (!isValidDate(p.deadline)) return { ok: false, error: "project.deadline must be YYYY-MM-DD" };
  if (!isValidDate(p.today)) return { ok: false, error: "project.today must be YYYY-MM-DD" };
  if (p.deadline <= p.today) return { ok: false, error: "project.deadline must be after today" };

  if (!Array.isArray(body.members)) return { ok: false, error: "members must be an array" };
  const n = body.members.length;
  if (n < AI_LIMITS.minMembers || n > AI_LIMITS.maxMembers) {
    return { ok: false, error: `members must have ${AI_LIMITS.minMembers}~${AI_LIMITS.maxMembers} entries` };
  }
  const members: AiMemberInput[] = [];
  for (let i = 0; i < n; i++) {
    const m = member(body.members[i], i);
    if (!m.ok) return m;
    if (members.some((x) => x.id === m.value.id)) return { ok: false, error: "member ids must be unique" };
    members.push(m.value);
  }

  const count = body.count;
  if (typeof count !== "number" || !Number.isInteger(count)) return { ok: false, error: "count must be an integer" };
  if (count < n) return { ok: false, error: `count must be at least the number of members (${n})` };
  if (count > AI_LIMITS.maxTasks) return { ok: false, error: `count must be at most ${AI_LIMITS.maxTasks}` };
  if (count > AI_LIMITS.totalPoints) return { ok: false, error: "count is too large" };

  if (body.approach !== "even" && body.approach !== "strengths") return { ok: false, error: "approach must be even or strengths" };

  return {
    ok: true,
    value: {
      project: { name: name.value, description: description.value, brief: brief.value, deadline: p.deadline, today: p.today },
      members,
      count,
      approach: body.approach,
    },
  };
}

/** The day before (YYYY-MM-DD) */
export function dayBefore(date: string): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

/**
 * Validates the AI's task list and returns every violation (used in the retry prompt).
 * - count = requested count, points are integers 1–100 totaling 100, only real members, at least one task per member
 * - due dates: on or after today, before the project deadline
 */
export function validateDraftTasks(tasks: unknown, req: AiDraftRequest): { ok: true; value: AiDraftTask[] } | { ok: false; errors: string[] } {
  if (!Array.isArray(tasks)) return { ok: false, errors: ["tasks must be an array"] };
  const errors: string[] = [];
  const ids = new Set(req.members.map((m) => m.id));
  const lastDue = dayBefore(req.project.deadline);
  const out: AiDraftTask[] = [];

  if (tasks.length !== req.count) errors.push(`expected exactly ${req.count} tasks, got ${tasks.length}`);
  if (tasks.length > AI_LIMITS.maxTasks) errors.push(`at most ${AI_LIMITS.maxTasks} tasks are allowed`);

  tasks.forEach((raw, i) => {
    const at = `task ${i + 1}`;
    if (!isObject(raw)) {
      errors.push(`${at} must be an object`);
      return;
    }
    const title = str(raw.title, `${at} title`, AI_LIMITS.titleMax, true);
    const description = str(raw.description, `${at} description`, AI_LIMITS.taskDescriptionMax, true);
    const why = str(raw.why, `${at} why`, AI_LIMITS.whyMax, true);
    for (const r of [title, description, why]) if (!r.ok) errors.push(r.error);

    let criteria: string[] = [];
    if (!Array.isArray(raw.criteria) || raw.criteria.some((c) => typeof c !== "string")) {
      errors.push(`${at} criteria must be an array of strings`);
    } else {
      criteria = raw.criteria.map((c: string) => c.trim()).filter(Boolean);
      if (!criteria.length) errors.push(`${at} needs at least one completion criterion`);
      if (criteria.length > AI_LIMITS.criteriaMax) errors.push(`${at} has more than ${AI_LIMITS.criteriaMax} criteria`);
      if (criteria.some((c) => c.length > AI_LIMITS.criterionMax)) errors.push(`${at} has a criterion longer than ${AI_LIMITS.criterionMax}`);
    }

    if (typeof raw.memberId !== "string" || !ids.has(raw.memberId)) errors.push(`${at} is assigned to an unknown member`);
    if (typeof raw.points !== "number" || !Number.isInteger(raw.points) || raw.points < 1 || raw.points > 100) {
      errors.push(`${at} points must be an integer 1~100`);
    }
    if (typeof raw.hours !== "number" || !Number.isFinite(raw.hours) || raw.hours <= 0 || raw.hours > AI_LIMITS.maxTaskHours) {
      errors.push(`${at} hours must be a positive number up to ${AI_LIMITS.maxTaskHours}`);
    }
    if (!isValidDate(raw.due)) errors.push(`${at} due must be YYYY-MM-DD`);
    else if (raw.due < req.project.today || raw.due > lastDue) {
      errors.push(`${at} due must be between ${req.project.today} and ${lastDue} (before the project deadline)`);
    }

    if (title.ok && description.ok && why.ok) {
      out.push({
        title: title.value,
        description: description.value,
        criteria,
        memberId: raw.memberId as string,
        points: raw.points as number,
        hours: typeof raw.hours === "number" ? Math.round(raw.hours * 10) / 10 : 0,
        due: raw.due as string,
        why: why.value,
      });
    }
  });

  const sum = tasks.reduce((s: number, t) => s + (isObject(t) && typeof t.points === "number" ? t.points : 0), 0);
  if (sum !== AI_LIMITS.totalPoints) errors.push(`points must total ${AI_LIMITS.totalPoints}, got ${sum}`);

  const assigned = new Set(tasks.map((t) => (isObject(t) ? t.memberId : undefined)));
  const missing = req.members.filter((m) => !assigned.has(m.id)).map((m) => m.id);
  if (missing.length) errors.push(`every member needs at least one task (missing: ${missing.join(", ")})`);

  return errors.length ? { ok: false, errors } : { ok: true, value: out };
}
