// App rules (pure functions). Owner: C
// Amounts, review thresholds and settlement math live here and are covered by unit tests (rules.test.ts).

import { shortWallet, toDateInput } from "./format";
import type { DraftApproach, Member, Project, Role, Task, TaskStatus } from "./types";

const DAY = 86_400_000;

// ---------- Common ----------

export function memberName(p: Project, wallet: string | null): string {
  if (!wallet) return "Unassigned";
  return p.members.find((m) => m.wallet === wallet)?.name ?? shortWallet(wallet);
}

export function isMember(p: Project, wallet: string): boolean {
  return p.members.some((m) => m.wallet === wallet);
}

export function paidCount(p: Project): number {
  return p.members.filter((m) => m.paid).length;
}

/** Total deposit pool = deposit per person × members who paid. Service mode uses on-chain values (locked pool, or actual deposits before locking) */
export function poolUnits(p: Project): number {
  if (p.chain) return Number(chainPool(p.chain));
  return p.depositUnits * paidCount(p);
}

// ---------- Service mode: amounts from on-chain records (computed as lamports bigint, number only for display) ----------

function chainPool(c: NonNullable<Project["chain"]>): bigint {
  const pool = BigInt(c.pool);
  return pool > 0n ? pool : c.members.reduce((s, m) => s + BigInt(m.deposited), 0n);
}

/** On-chain task value: done = actual refund, otherwise pool × points / 100 (floor, same formula as on-chain task_value) */
function chainTaskValues(p: Project, c: NonNullable<Project["chain"]>): Record<string, number> {
  const pool = chainPool(c);
  return Object.fromEntries(
    p.tasks.map((t) => [t.id, Number(t.chain && t.chain.status === "Done" ? BigInt(t.chain.refunded) : (pool * BigInt(t.points)) / 100n)]),
  );
}

export function totalPoints(tasks: Task[]): number {
  return tasks.reduce((sum, t) => sum + t.points, 0);
}

/** Value per task = pool × points share. Largest-remainder rounding so the total equals the pool exactly */
export function taskValues(p: Project): Record<string, number> {
  if (p.chain) return chainTaskValues(p, p.chain);
  const pool = poolUnits(p);
  const total = totalPoints(p.tasks);
  const out: Record<string, number> = {};
  if (total === 0) return out;
  const raw = p.tasks.map((t) => ({ id: t.id, exact: (pool * t.points) / total }));
  let used = 0;
  for (const r of raw) {
    out[r.id] = Math.floor(r.exact);
    used += out[r.id];
  }
  const byRemainder = [...raw].sort((a, b) => (b.exact % 1) - (a.exact % 1));
  for (let i = 0; used < pool && i < byRemainder.length; i++, used++) out[byRemainder[i].id] += 1;
  return out;
}

// ---------- Review (S13) ----------

/** Approval threshold = 2/3 of the members other than the assignee (4-person team → 2 of 3) */
export function requiredApprovals(p: Project): number {
  return Math.max(1, Math.ceil(((p.members.length - 1) * 2) / 3));
}

export function reviewersOf(p: Project, task: Task): Member[] {
  return p.members.filter((m) => m.wallet !== task.assignee);
}

export function approvalCount(task: Task): number {
  return task.reviews.filter((r) => r.decision === "approved").length;
}

export function hasReviewed(task: Task, wallet: string): boolean {
  return task.reviews.some((r) => r.reviewer === wallet);
}

export function needsMyReview(task: Task, me: string): boolean {
  return task.status === "review" && task.assignee !== me && !hasReviewed(task, me);
}

// ---------- Agreement checks (S7, S9) ----------

export interface Check {
  label: string;
  ok: boolean;
}

export function agreementChecks(p: Project, tasks: Task[] = p.tasks): Check[] {
  return [
    { label: "Points must total 100", ok: totalPoints(tasks) === 100 },
    { label: "Every member has a task", ok: p.members.every((m) => tasks.some((t) => t.assignee === m.wallet)) },
    { label: "Every task has an assignee", ok: tasks.length > 0 && tasks.every((t) => t.assignee !== null) },
    {
      label: "Each task needs 1–100 whole points",
      ok: tasks.every((t) => Number.isInteger(t.points) && t.points >= 1 && t.points <= 100),
    },
  ];
}

export function agreementReady(p: Project, tasks: Task[] = p.tasks): boolean {
  return agreementChecks(p, tasks).every((c) => c.ok);
}

/** Points above which one member is flagged as overloaded (4 members → 40) */
export function overloadLimit(memberCount: number): number {
  return Math.round(160 / Math.max(memberCount, 1));
}

export function pointsByMember(p: Project, tasks: Task[] = p.tasks): Record<string, number> {
  const out: Record<string, number> = Object.fromEntries(p.members.map((m) => [m.wallet, 0]));
  for (const t of tasks) if (t.assignee && t.assignee in out) out[t.assignee] += t.points;
  return out;
}

export function draftWarnings(p: Project, tasks: Task[]): string[] {
  const loads = pointsByMember(p, tasks);
  const limit = overloadLimit(p.members.length);
  const warnings: string[] = [];
  const over = p.members.filter((m) => loads[m.wallet] > limit).map((m) => m.name);
  if (over.length) warnings.push(`${over.join(", ")}: more than ${limit} points`);
  if (totalPoints(tasks) !== 100) warnings.push("Points must total 100");
  const missing = p.members.filter((m) => !tasks.some((t) => t.assignee === m.wallet)).map((m) => m.name);
  if (missing.length) warnings.push(`${missing.join(", ")}: no task assigned`);
  if (tasks.some((t) => !t.assignee)) warnings.push("A task has no assignee");
  return warnings;
}

// ---------- Progress (S2, S11) ----------

export interface Progress {
  points: number;
  donePoints: number;
  /** 0~1 */
  completion: number;
  /** Amount received once all assigned work is approved */
  expected: number;
  /** Amount already approved */
  confirmed: number;
}

export function memberProgress(p: Project, wallet: string): Progress {
  const values = taskValues(p);
  const mine = p.tasks.filter((t) => t.assignee === wallet);
  const points = totalPoints(mine);
  const done = mine.filter((t) => t.status === "done");
  const donePoints = totalPoints(done);
  return {
    points,
    donePoints,
    completion: points ? donePoints / points : 0,
    expected: mine.reduce((s, t) => s + (values[t.id] ?? 0), 0),
    confirmed: done.reduce((s, t) => s + (values[t.id] ?? 0), 0),
  };
}

export function teamCompletion(p: Project): number {
  const total = totalPoints(p.tasks);
  return total ? totalPoints(p.tasks.filter((t) => t.status === "done")) / total : 0;
}

/** Tasks that can be taken over during cleanup */
export function canTakeOver(p: Project, task: Task, me: string): boolean {
  return p.status === "cleanup" && task.assignee !== me && (task.status === "ready" || task.status === "progress");
}

// ---------- Settlement (S15, S16) ----------

export interface MemberResult {
  wallet: string;
  name: string;
  /** Points originally assigned */
  ownPoints: number;
  /** Points of the original tasks the member finished personally */
  ownDonePoints: number;
  takeoverPoints: number;
  /** 0–1, based on the original tasks */
  completion: number;
  refund: number;
  takeover: number;
  /** Share of the unfinished work split among completers */
  redistributed: number;
  final: number;
}

export function originalOwner(t: Task): string | null {
  return t.originalAssignee ?? t.assignee;
}

/**
 * Settlement rules
 * - An approved task's value goes to its current assignee. If that is not the original assignee, it is a takeover reward.
 * - The value of tasks never completed is split evenly among members who finished 100% of their own tasks (everyone if none).
 * - The sum of every member's final amount = the pool.
 */
export function settlementResults(p: Project): MemberResult[] {
  if (p.chain) return chainSettlement(p, p.chain);
  const values = taskValues(p);
  const results: MemberResult[] = p.members.map((m) => {
    const own = p.tasks.filter((t) => originalOwner(t) === m.wallet);
    const ownDone = own.filter((t) => t.status === "done" && t.assignee === m.wallet);
    const takeovers = p.tasks.filter((t) => t.status === "done" && t.assignee === m.wallet && originalOwner(t) !== m.wallet);
    const ownPoints = totalPoints(own);
    const ownDonePoints = totalPoints(ownDone);
    return {
      wallet: m.wallet,
      name: m.name,
      ownPoints,
      ownDonePoints,
      takeoverPoints: totalPoints(takeovers),
      completion: ownPoints ? ownDonePoints / ownPoints : 0,
      refund: ownDone.reduce((s, t) => s + (values[t.id] ?? 0), 0),
      takeover: takeovers.reduce((s, t) => s + (values[t.id] ?? 0), 0),
      redistributed: 0,
      final: 0,
    };
  });

  const leftover = p.tasks.filter((t) => t.status !== "done").reduce((s, t) => s + (values[t.id] ?? 0), 0);
  if (leftover > 0 && results.length) {
    let recipients = results.filter((r) => r.ownPoints > 0 && r.completion === 1);
    if (!recipients.length) recipients = results;
    const share = Math.floor(leftover / recipients.length);
    const rest = leftover - share * recipients.length;
    recipients.forEach((r, i) => (r.redistributed = share + (i < rest ? 1 : 0)));
  }
  for (const r of results) r.final = r.refund + r.takeover + r.redistributed;
  return results;
}

// ---------- AI draft (S8, S9) — local rules used in guest mode; service mode calls the AI API ----------

interface Template {
  title: string;
  description: string;
  criteria: string[];
  role: Role;
  hours: number;
}

const ASSIGNMENT_SET: Template[] = [
  { title: "Research", description: "Compare credible sources for the assignment.", criteria: ["5 credible sources", "Cited research notes", "Shared findings summary"], role: "Research", hours: 6 },
  { title: "Slide deck", description: "Turn findings into a clear slide deck.", criteria: ["10 clear slides", "Charts explain findings", "Sources credited"], role: "Slides/Design", hours: 4 },
  { title: "Written report", description: "Write a coherent, evidence-based report.", criteria: ["1,500-word report", "Sources fully cited", "Proofread final document"], role: "Writing", hours: 6 },
  { title: "Presentation and rehearsal", description: "Prepare and rehearse the team talk.", criteria: ["5-minute presentation", "All sections covered", "Rehearsal recording shared"], role: "Presenting", hours: 4 },
];

const GENERAL_SET: Template[] = [
  { title: "Requirements and scope", description: "Review the assignment brief and define deliverables.", criteria: ["Agreed scope", "Milestones listed", "Deliverables defined"], role: "Coordination", hours: 3 },
  { title: "Research", description: "Gather and compare relevant information.", criteria: ["Credible references", "Shared notes"], role: "Research", hours: 5 },
  { title: "Core deliverable", description: "Prepare the main assignment deliverable.", criteria: ["Complete draft", "Meets agreed requirements"], role: "Writing", hours: 6 },
  { title: "Review and submission", description: "Verify the deliverable against the brief and prepare submission.", criteria: ["Reviewed deliverable", "Submission checklist"], role: "Coordination", hours: 3 },
];

const EXTRAS: Template[] = [
  { title: "Requirements and planning", description: "Confirm scope and deliverables from the brief.", criteria: ["Documented scope", "Milestones"], role: "Coordination", hours: 3 },
  { title: "Evidence synthesis", description: "Organize findings into a shared argument.", criteria: ["Referenced summary of findings"], role: "Research", hours: 4 },
  { title: "Quality review", description: "Check completeness and consistency.", criteria: ["Review checklist", "Corrected issues"], role: "Writing", hours: 3 },
  { title: "Final submission", description: "Package and verify the final deliverables.", criteria: ["Submission-ready files"], role: "Coordination", hours: 2 },
];

export interface DraftInput {
  brief: string;
  count: number;
  approach: DraftApproach;
}

export const DRAFT_MIN = 3;
export const DRAFT_MAX = 8;

function templatesFor(brief: string, count: number): Template[] {
  let base = /report|slide|presentation|strategy/i.test(brief) ? [...ASSIGNMENT_SET] : [...GENERAL_SET];
  if (count === 3) {
    const [a, b, c, d] = base;
    base = [a, { ...b, title: `${b.title} + ${c.title}`, description: `${b.description} ${c.description}`, criteria: [...b.criteria, ...c.criteria], hours: b.hours + c.hours }, d];
  }
  if (count > 4) base = [...base, ...EXTRAS.slice(0, count - 4)];
  return base.slice(0, count);
}

function prefers(m: Member, role: Role): boolean {
  return !!m.workingStyle?.good.includes(role);
}

function avoids(m: Member, role: Role): boolean {
  return !!m.workingStyle?.avoid.includes(role);
}

/** Builds a task draft from the brief, team and working styles. Points always total 100 */
export function generateDraft(p: Project, input: DraftInput, newId: () => string): Task[] {
  const count = Math.min(DRAFT_MAX, Math.max(DRAFT_MIN, input.count));
  const templates = templatesFor(input.brief, count);
  const q = Math.floor(100 / count);
  const r = 100 % count;
  const due = toDateInput(p.deadline - DAY);
  const loads: Record<string, number> = Object.fromEntries(p.members.map((m) => [m.wallet, 0]));
  const leastLoaded = (pool: Member[]) =>
    pool.reduce((best, m) => (loads[m.wallet] < loads[best.wallet] ? m : best), pool[0]);

  return templates.map((tpl, i) => {
    const points = q + (i < r ? 1 : 0);
    let who: Member;
    let why: string;
    if (input.approach === "strengths") {
      const matched = p.members.filter((m) => prefers(m, tpl.role) && !avoids(m, tpl.role));
      const pool = matched.length ? matched : p.members.filter((m) => !avoids(m, tpl.role));
      who = leastLoaded(pool.length ? pool : p.members);
      const style = who.workingStyle;
      why = prefers(who, tpl.role) && style
        ? `Why: prefers ${tpl.role.toLowerCase()}, ${style.hours} hrs/week available`
        : "Why: balanced by current load";
    } else {
      who = leastLoaded(p.members);
      why = "Why: even split by points";
    }
    loads[who.wallet] += points;
    return {
      id: newId(),
      title: tpl.title,
      description: tpl.description,
      criteria: [...tpl.criteria],
      assignee: who.wallet,
      originalAssignee: null,
      points,
      due,
      hours: tpl.hours,
      why,
      status: "ready" as TaskStatus,
      submission: null,
      reviews: [],
      feedback: null,
      doneAt: null,
      approvedBy: [],
    };
  });
}

/** Empty task (S7 "Add task") */
export function blankTask(id: string, p: Project): Task {
  return {
    id,
    title: "",
    description: "",
    criteria: [],
    assignee: null,
    originalAssignee: null,
    points: 25,
    due: toDateInput(p.deadline - DAY),
    hours: null,
    why: null,
    status: "ready",
    submission: null,
    reviews: [],
    feedback: null,
    doneAt: null,
    approvedBy: [],
  };
}

/** Project status → sidebar and card label */
export function statusLabel(status: Project["status"]): string {
  return {
    recruiting: "Recruiting",
    agreement: "Writing agreement",
    signing: "Signing",
    active: "In progress",
    cleanup: "Cleanup period",
    settled: "Done",
    cancelled: "Cancelled",
  }[status];
}

/** Sidebar filter group */
export function filterGroup(status: Project["status"]): "In progress" | "Recruiting" | "Done" {
  if (status === "recruiting") return "Recruiting";
  if (status === "settled" || status === "cancelled") return "Done";
  return "In progress";
}

/**
 * Service-mode settlement uses the on-chain records as-is.
 * - Refunds and takeover rewards = refunded of the completed Tasks (already paid to the current assignee)
 * - Settlement = member.settlement if claimed, otherwise the expected share floor(settlement pool / recipients). The last claimant gets the remainder.
 * - Recipients = members who finished all their own tasks themselves (everyone if none). Before settlement it is estimated from current records.
 */
function chainSettlement(p: Project, c: NonNullable<Project["chain"]>): MemberResult[] {
  const settled = c.status === "settled";
  const pool = settled ? BigInt(c.settlementPool) : chainPool(c) - BigInt(c.paidOut);
  const completers = c.members.filter((m) => m.points > 0 && m.donePoints === m.points);
  const settleAll = settled ? c.settleAll : completers.length === 0;
  const eligible = new Set((settleAll ? c.members : completers).map((m) => m.wallet));
  const share = eligible.size ? pool / BigInt(eligible.size) : 0n;
  const name = (w: string) => p.members.find((m) => m.wallet === w)?.name ?? shortWallet(w);
  const refunded = (t: Task) => BigInt(t.chain?.refunded ?? "0");

  return c.members.map((m) => {
    const done = p.tasks.filter((t) => t.status === "done" && t.assignee === m.wallet);
    const own = done.filter((t) => !t.originalAssignee || t.originalAssignee === m.wallet);
    const takeovers = done.filter((t) => t.originalAssignee && t.originalAssignee !== m.wallet);
    const refund = own.reduce((s, t) => s + refunded(t), 0n);
    const takeover = takeovers.reduce((s, t) => s + refunded(t), 0n);
    const redistributed = m.claimed ? BigInt(m.settlement) : eligible.has(m.wallet) ? share : 0n;
    return {
      wallet: m.wallet,
      name: name(m.wallet),
      ownPoints: m.points,
      ownDonePoints: m.donePoints,
      takeoverPoints: totalPoints(takeovers),
      completion: m.points ? m.donePoints / m.points : 0,
      refund: Number(refund),
      takeover: Number(takeover),
      redistributed: Number(redistributed),
      final: Number(refund + takeover + redistributed),
    };
  });
}

// ---------- Cancel before start and return deposits (service mode, same conditions as on-chain cancel_project) ----------

/** Not started and a deadline condition passed: short of members after the deposit deadline, or the work deadline passed in Recruiting/Agreement/Signing */
export function canCancel(p: Project, now: number): boolean {
  const c = p.chain;
  if (!c || !["recruiting", "agreement", "signing"].includes(c.status)) return false;
  const shortfall = c.status === "recruiting" && c.members.length < c.teamSize && now > p.depositDeadline;
  return shortfall || now >= p.deadline;
}

/** Whether this wallet still has a deposit to withdraw (deposited and not returned yet) */
export function depositOwed(p: Project, wallet: string): boolean {
  const m = p.chain?.members.find((x) => x.wallet === wallet);
  return !!m && BigInt(m.deposited) > 0n && !m.claimed;
}

/** Whether every task was approved before the deadline (on-chain, each approval already refunded in full → effectively finished) */
export function allWorkDone(p: Project): boolean {
  return (p.status === "active" || p.status === "cleanup") && p.tasks.length > 0 && p.tasks.every((t) => t.status === "done");
}

/** Display stage: shows "Done" (settled) once every task is approved, even before the deadline (the on-chain status is unchanged) */
export function displayStatus(p: Project): Project["status"] {
  return allWorkDone(p) ? "settled" : p.status;
}
