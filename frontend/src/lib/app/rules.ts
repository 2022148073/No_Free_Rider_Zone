// 화면 목업의 규칙 (순수 함수). 소유자: C
// 금액·검토 기준·정산 계산을 한곳에 모아 단위 테스트(rules.test.ts)로 검증한다.

import { shortWallet, toDateInput } from "./format";
import type { DraftApproach, Member, Project, Role, Task, TaskStatus } from "./types";

const DAY = 86_400_000;

// ---------- 공통 ----------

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

/** 전체 보증금 풀 = 1인 보증금 × 입금한 인원. 서비스 모드는 온체인 값 (확정 풀, 확정 전에는 실제 입금 합계) */
export function poolUnits(p: Project): number {
  if (p.chain) return Number(chainPool(p.chain));
  return p.depositUnits * paidCount(p);
}

// ---------- 서비스 모드: 온체인 기록 기준 금액 (lamports bigint로 계산, 표시할 때만 number) ----------

function chainPool(c: NonNullable<Project["chain"]>): bigint {
  const pool = BigInt(c.pool);
  return pool > 0n ? pool : c.members.reduce((s, m) => s + BigInt(m.deposited), 0n);
}

/** 온체인 태스크 금액: 완료 = 실제 환급액, 그 밖 = pool × points / 100 (내림, 온체인 task_value와 같은 식) */
function chainTaskValues(p: Project, c: NonNullable<Project["chain"]>): Record<string, number> {
  const pool = chainPool(c);
  return Object.fromEntries(
    p.tasks.map((t) => [t.id, Number(t.chain && t.chain.status === "Done" ? BigInt(t.chain.refunded) : (pool * BigInt(t.points)) / 100n)]),
  );
}

export function totalPoints(tasks: Task[]): number {
  return tasks.reduce((sum, t) => sum + t.points, 0);
}

/** 태스크별 금액 = 풀 × 포인트 비율. 최대 잔여 방식으로 합계가 풀과 정확히 같다 */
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

// ---------- 검토 (S13) ----------

/** 승인 기준 = 담당자를 뺀 인원의 2/3 이상 (4명 팀 → 3명 중 2명) */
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

// ---------- 합의서 검증 (S7, S9) ----------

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

/** 한 사람에게 몰렸다고 경고할 포인트 (4명 → 40) */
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

// ---------- 진행 현황 (S2, S11) ----------

export interface Progress {
  points: number;
  donePoints: number;
  /** 0~1 */
  completion: number;
  /** 맡은 일을 모두 승인받으면 받을 금액 */
  expected: number;
  /** 이미 승인된 금액 */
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

/** 정리 기간에 인수할 수 있는 태스크 */
export function canTakeOver(p: Project, task: Task, me: string): boolean {
  return p.status === "cleanup" && task.assignee !== me && (task.status === "ready" || task.status === "progress");
}

// ---------- 정산 (S15, S16) ----------

export interface MemberResult {
  wallet: string;
  name: string;
  /** 원래 배정받은 포인트 */
  ownPoints: number;
  /** 원래 태스크 중 본인이 끝낸 포인트 */
  ownDonePoints: number;
  takeoverPoints: number;
  /** 0~1, 원래 태스크 기준 */
  completion: number;
  refund: number;
  takeover: number;
  /** 아무도 끝내지 못한 몫을 완료자에게 나눈 금액 */
  redistributed: number;
  final: number;
}

export function originalOwner(t: Task): string | null {
  return t.originalAssignee ?? t.assignee;
}

/**
 * 정산 규칙
 * - 승인된 태스크의 금액은 현재 담당자에게 간다. 원래 담당자가 아니면 인수 보상(takeover)이다.
 * - 끝내 완료되지 않은 태스크의 금액은 자기 태스크를 100% 끝낸 멤버에게 균등 분배한다 (없으면 전원).
 * - 모든 멤버의 final 합계 = 풀.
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

// ---------- AI 초안 (S8, S9) — 로컬 규칙으로 흉내 낸다. 실제 AI 서비스는 연결하지 않는다 ----------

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

/** 브리프·인원·업무 스타일로 태스크 초안을 만든다. 포인트 합계는 항상 100 */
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

/** 빈 태스크 (S7 "Add task") */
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

/** 프로젝트 상태 → 사이드바·카드 표기 */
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

/** 사이드바 필터 분류 */
export function filterGroup(status: Project["status"]): "In progress" | "Recruiting" | "Done" {
  if (status === "recruiting") return "Recruiting";
  if (status === "settled" || status === "cancelled") return "Done";
  return "In progress";
}

/**
 * 서비스 모드 정산: 온체인 기록을 그대로 쓴다.
 * - 환급·인수 보상 = 완료된 Task의 refunded (현재 담당자에게 지급됨)
 * - 정산금 = 수령했으면 member.settlement, 아니면 예상 몫 floor(정산 풀 / 수령 대상 수). 마지막 수령자가 나머지를 받는다.
 * - 수령 대상 = 자기 태스크를 모두 직접 끝낸 멤버 (없으면 전원). 정산 전에는 현재 기록으로 예상한다.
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

// ---------- 시작 전 취소·보증금 반환 (서비스 모드, 온체인 cancel_project 조건과 같다) ----------

/** 시작 전이고 마감 조건이 지났는지: 정원 미달로 입금 마감이 지남, 또는 Recruiting·Agreement·Signing에서 작업 마감이 지남 */
export function canCancel(p: Project, now: number): boolean {
  const c = p.chain;
  if (!c || !["recruiting", "agreement", "signing"].includes(c.status)) return false;
  const shortfall = c.status === "recruiting" && c.members.length < c.teamSize && now > p.depositDeadline;
  return shortfall || now >= p.deadline;
}

/** 이 지갑이 돌려받을 보증금이 남았는지 (예치했고 아직 반환받지 않음) */
export function depositOwed(p: Project, wallet: string): boolean {
  const m = p.chain?.members.find((x) => x.wallet === wallet);
  return !!m && BigInt(m.deposited) > 0n && !m.claimed;
}

/** 마감 전에 모든 태스크가 승인 완료됐는지 (온체인에서는 승인 때마다 이미 전액 환급됨 → 사실상 끝난 프로젝트) */
export function allWorkDone(p: Project): boolean {
  return (p.status === "active" || p.status === "cleanup") && p.tasks.length > 0 && p.tasks.every((t) => t.status === "done");
}

/** 화면 표시용 단계: 모든 태스크가 승인 완료됐으면 마감 전이라도 "Done"(settled)으로 보여 준다 (온체인 상태는 그대로) */
export function displayStatus(p: Project): Project["status"] {
  return allWorkDone(p) ? "settled" : p.status;
}
