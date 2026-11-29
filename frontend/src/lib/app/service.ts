// Conversions between the app store and the server API in service mode (real wallet + server). Owner: C
// - The server stores off-chain data only. Deposits, status, points, assignees, signatures, approvals and settlement come from the chain.
// - This file does not import store.ts (pure conversions + API calls).

import type { DraftDto, DraftTaskDto, ProjectDetailDto, WorkingStyleDto } from "@/lib/backend/types";
import { USE_MOCK } from "../solana/config";
import { AI_ROLES, type AiDraftRequest, type AiDraftTask, type AiRole } from "../../server/ai/contract";

import { shortWallet, toDateInput } from "./format";
import type { DraftInput } from "./rules";
import type { ProjectView, TaskView } from "../solana/types";

import type { AiDraft, ChainProject, Project, Role, Task, TaskStatus, WorkingStyle } from "./types";

/** With NEXT_PUBLIC_USE_MOCK=false, real-wallet sessions use the server. The guest wallet always uses sample data */
export const SERVICE_ENABLED = !USE_MOCK;

/** Minimum AI draft size = team size (every member needs at least one task) */
export function minDraftCount(memberCount: number, floor: number): number {
  return Math.max(floor, memberCount);
}

// ---------- Server → app ----------

export function styleFromDto(s: WorkingStyleDto): WorkingStyle {
  const roles = (xs: string[]) => xs.filter((x): x is Role => (AI_ROLES as readonly string[]).includes(x)) as Role[];
  return { good: roles(s.good), avoid: roles(s.avoid), hours: s.hours, busyStart: s.busyStart, busyEnd: s.busyEnd, notes: s.notes };
}

function blankTask(id: string): Task {
  return {
    id,
    title: "",
    description: "",
    criteria: [],
    assignee: null,
    originalAssignee: null,
    points: 0,
    due: "",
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

export function draftFromDto(d: DraftDto): AiDraft {
  return {
    brief: d.brief,
    count: d.count,
    approach: d.approach,
    regenerationsLeft: d.regenerationsLeft,
    serverId: d.id,
    model: d.model,
    tasks: d.tasks.map((t) => ({ ...blankTask(t.id), title: t.title, description: t.description, criteria: t.criteria, due: t.due, hours: t.hours, why: t.why, assignee: t.assignee, points: t.points })),
  };
}

const STATUS: Record<ProjectView["status"], Project["status"]> = {
  Recruiting: "recruiting",
  Agreement: "agreement",
  Signing: "signing",
  Active: "active",
  Cleanup: "cleanup",
  Settled: "settled",
  Cancelled: "cancelled",
};

/** On-chain account (bigint) → app summary (amounts as strings) */
export function chainFromView(v: ProjectView): ChainProject {
  return {
    address: v.address,
    leader: v.leader,
    projectId: v.projectId.toString(),
    metaHash: v.metaHash,
    depositLamports: v.depositLamports.toString(),
    teamSize: v.teamSize,
    status: STATUS[v.status],
    deadline: v.deadline,
    cleanupPeriod: v.cleanupPeriod,
    cleanupEndsAt: v.cleanupEndsAt,
    pool: v.pool.toString(),
    paidOut: v.paidOut.toString(),
    taskCount: v.taskCount,
    liveTasks: v.liveTasks,
    totalPoints: v.totalPoints,
    agreementHash: v.agreementHash,
    agreementVersion: v.agreementVersion,
    settlementPool: v.settlementPool.toString(),
    recipients: v.recipients,
    settleAll: v.settleAll,
    claimedRecipients: v.claimedRecipients,
    settlementPaid: v.settlementPaid.toString(),
    members: v.members.map((m) => ({ ...m, deposited: m.deposited.toString(), refunded: m.refunded.toString(), settlement: m.settlement.toString() })),
  };
}

/** Overwrites off-chain values only (names, descriptions, working styles, drafts, change requests); on-chain values are untouched */
function overlayOffchain(local: Project | undefined, d: ProjectDetailDto): Project {
  const created = Date.parse(d.createdAt);
  const p: Project = local
    ? structuredClone(local)
    : {
        id: d.id,
        name: d.name,
        description: d.description,
        leader: d.leader,
        depositUnits: 0,
        teamSize: d.members.length,
        createdAt: created,
        depositDeadline: created,
        deadline: created,
        cleanupEndsAt: null,
        status: "recruiting",
        members: d.members.map((m) => ({ wallet: m.wallet, name: m.displayName, paid: false, signed: false, claimed: false, workingStyle: null })),
        tasks: [],
        changeRequests: [],
        inviteCode: "",
        draft: null,
      };
  p.name = d.name;
  p.description = d.description;
  p.pda = d.projectPda;
  for (const m of p.members) {
    const dm = d.members.find((x) => x.wallet === m.wallet);
    if (dm) m.name = dm.displayName;
    const style = d.workingStyles[m.wallet];
    if (style) m.workingStyle = styleFromDto(style);
  }
  if (d.draft && p.draft?.serverId !== d.draft.id) p.draft = draftFromDto(d.draft);
  if (!d.draft && p.draft?.serverId) p.draft = null;
  p.changeRequests = d.changeRequests.map((c) => ({ author: c.author, note: c.note, at: Date.parse(c.createdAt) }));
  return p;
}

/**
 * Server off-chain data + on-chain accounts → Project for the screens.
 * - view === undefined: chain not read yet or failed → keep the last known on-chain values (chain undefined = loading on first load)
 * - view === null: no on-chain account → chain null (unconfirmed). Deposits and status are never invented
 * - view present: status, deadlines, members, deposits, signatures, assignees, points, submissions, approvals, refunds and settlement come from the chain
 * DB and chain are linked by Project PDA / Task PDA (or index). Route ids remain the DB uuids.
 */
export function mergeServerProject(local: Project | undefined, d: ProjectDetailDto, view?: ProjectView | null, chainTasks: TaskView[] = []): Project {
  const p = overlayOffchain(local, d);
  if (view === undefined) return p;
  if (view === null) {
    p.chain = null;
    p.status = "recruiting";
    p.depositUnits = 0;
    p.teamSize = d.members.length;
    p.members = d.members.map((m) => ({ wallet: m.wallet, name: m.displayName, paid: false, signed: false, claimed: false, workingStyle: d.workingStyles[m.wallet] ? styleFromDto(d.workingStyles[m.wallet]) : null }));
    p.tasks = [];
    return p;
  }

  const c = chainFromView(view);
  p.chain = c;
  p.pda = view.address;
  p.leader = view.leader;
  p.status = c.status;
  p.depositUnits = Number(view.depositLamports);
  p.teamSize = view.teamSize;
  p.createdAt = view.createdAt * 1000;
  p.depositDeadline = view.depositDeadline * 1000;
  p.deadline = view.deadline * 1000;
  p.cleanupEndsAt = view.cleanupEndsAt ? view.cleanupEndsAt * 1000 : null;

  // Members: in on-chain order (approval bitmask index). While recruiting, people who accepted the invite but have not deposited are appended as unpaid
  const nameOf = (w: string) => d.members.find((m) => m.wallet === w)?.displayName ?? shortWallet(w);
  const styleOf = (w: string) => (d.workingStyles[w] ? styleFromDto(d.workingStyles[w]) : null);
  p.members = c.members.map((m) => ({ wallet: m.wallet, name: nameOf(m.wallet), paid: BigInt(m.deposited) > 0n, signed: m.signed, claimed: m.claimed, workingStyle: styleOf(m.wallet) }));
  if (c.status === "recruiting") {
    for (const m of d.members) {
      if (!p.members.some((x) => x.wallet === m.wallet)) p.members.push({ wallet: m.wallet, name: m.displayName, paid: false, signed: false, claimed: false, workingStyle: styleOf(m.wallet) });
    }
  }

  // Tasks: on-chain Task + DB content
  const prev = local?.tasks ?? [];
  const used = new Set<string>();
  const tasks: Task[] = chainTasks.map((t) => {
    const db = d.tasks.find((x) => x.taskPda === t.address) ?? d.tasks.find((x) => x.taskIndex === t.index && !x.taskPda);
    if (db) used.add(db.id);
    const id = db?.id ?? t.address;
    const old = prev.find((x) => x.id === id);
    const subs = d.submissions.filter((s) => s.taskId === db?.id);
    const sub = subs.filter((s) => s.submissionHash === t.submissionHash).pop();
    const lastRejected = subs.flatMap((s) => s.reviews).filter((r) => r.decision === "rejected").pop();
    const approvers = c.members.filter((_, i) => (t.approvals >> i) & 1).map((m) => m.wallet);
    const status: TaskStatus =
      t.status === "Done" ? "done" : t.status === "InReview" ? "review" : t.originalAssignee || t.rejectCount > 0 || db?.startedAt || old?.status === "progress" ? "progress" : "ready";
    return {
      ...blankTask(id),
      title: db?.pending?.content.title ?? db?.title ?? `Task #${t.index + 1} (details unavailable)`,
      description: db?.pending?.content.description ?? db?.description ?? "",
      criteria: db?.pending?.content.criteria ?? db?.criteria ?? [],
      due: db?.pending?.content.due ?? db?.due ?? "",
      hours: db?.hours ?? null,
      why: db?.why ?? null,
      assignee: t.assignee,
      originalAssignee: t.originalAssignee,
      points: t.points,
      status,
      submission:
        status === "review" || status === "done"
          ? sub
            ? { id: sub.id, checked: sub.checked, url: sub.url, note: sub.note, fileName: sub.fileName, hasFile: sub.hasFile, at: Date.parse(sub.createdAt) }
            : { checked: [], url: "", note: "Submission details unavailable (stored off-chain).", fileName: null, at: t.submittedAt * 1000 }
          : null,
      reviews: approvers.map((w) => ({ reviewer: w, decision: "approved" as const, reason: "", at: t.submittedAt * 1000 })),
      feedback: status === "progress" && t.rejectCount > 0 ? (lastRejected?.reason ?? "Changes requested.") : null,
      doneAt: t.doneAt ? t.doneAt * 1000 : null,
      approvedBy: t.status === "Done" ? approvers : [],
      chain: {
        address: t.address,
        index: t.index,
        status: t.status,
        contentHash: t.contentHash,
        submissionHash: t.submissionHash,
        submittedAt: t.submittedAt,
        approvals: t.approvals,
        rejectCount: t.rejectCount,
        refunded: t.refunded.toString(),
        payer: t.payer,
      },
    };
  });
  // Agreement stage: also show DB tasks not on-chain yet (drafts or failed); assignee and points come only from this browser's input
  if (c.status === "agreement") {
    for (const db of d.tasks) {
      if (used.has(db.id) || db.taskPda) continue;
      const old = prev.find((x) => x.id === db.id && !x.chain);
      tasks.push({ ...blankTask(db.id), title: db.title, description: db.description, criteria: db.criteria, due: db.due, hours: db.hours, why: db.why, assignee: old?.assignee ?? null, points: old?.points ?? 0 });
    }
  }
  p.tasks = tasks;
  return p;
}

// ---------- App → server ----------

export function taskContent(t: Task) {
  return { title: t.title.trim(), description: t.description.trim(), criteria: t.criteria.map((c) => c.trim()).filter(Boolean), due: t.due, hours: t.hours, why: t.why };
}

export function draftToDto(d: AiDraft): { id: string | null; brief: string; count: number; approach: AiDraft["approach"]; tasks: DraftTaskDto[]; model: string | null; edited: boolean; regenerationsLeft: number } {
  return {
    id: d.serverId ?? null,
    brief: d.brief,
    count: d.count,
    approach: d.approach,
    model: d.model ?? null,
    edited: !!d.edited,
    regenerationsLeft: d.regenerationsLeft,
    tasks: d.tasks.map((t) => ({ id: t.id, ...taskContent(t), assignee: t.assignee, points: t.points })),
  };
}

export function styleToDto(s: WorkingStyle): WorkingStyleDto {
  return { good: s.good, avoid: s.avoid, hours: Math.round(s.hours), busyStart: s.busyStart, busyEnd: s.busyEnd, notes: s.notes };
}

/**
 * AI request. Members are sent only as aliases m1..mN in order (no wallet addresses or names).
 * aliases: alias → wallet (used only in this browser to map the response back)
 */
export function buildAiRequest(p: Project, input: DraftInput, now: number): { req: AiDraftRequest; aliases: Record<string, string> } {
  const aliases: Record<string, string> = {};
  const roles = (xs: Role[] | undefined) => (xs ?? []).filter((x): x is AiRole => (AI_ROLES as readonly string[]).includes(x));
  const members = p.members.map((m, i) => {
    const id = `m${i + 1}`;
    aliases[id] = m.wallet;
    const s = m.workingStyle;
    return { id, good: roles(s?.good), avoid: roles(s?.avoid), hours: s?.hours ?? 0, busyStart: s?.busyStart ?? "", busyEnd: s?.busyEnd ?? "", notes: s?.notes ?? "" };
  });
  return {
    req: {
      // AI validation works in whole days (deadline > today). Projects ending today (custom timing) send tomorrow as the planning deadline (task due dates = today)
      project: { name: p.name, description: p.description, brief: input.brief, deadline: toDateInput(p.deadline) > toDateInput(now) ? toDateInput(p.deadline) : toDateInput(now + 86_400_000), today: toDateInput(now) },
      members,
      count: input.count,
      approach: input.approach,
    },
    aliases,
  };
}

/** AI response → app Task. Maps aliases back to wallets */
export function tasksFromAi(tasks: AiDraftTask[], aliases: Record<string, string>, newId: () => string): Task[] {
  return tasks.map((t) => ({
    ...blankTask(newId()),
    title: t.title,
    description: t.description,
    criteria: [...t.criteria],
    assignee: aliases[t.memberId] ?? null,
    points: t.points,
    due: t.due,
    hours: t.hours,
    why: t.why,
  }));
}

/** Invite link (service mode). Guest mode uses the display-only address */
export function inviteUrl(code: string, origin: string): string {
  return `${origin}/invite/${code}`;
}
