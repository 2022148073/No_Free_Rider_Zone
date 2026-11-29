// 서비스 모드(실제 지갑 + 서버)에서 목업 저장소와 서버 API를 잇는 변환 함수. 소유자: C
// - 서버에는 오프체인 데이터만 저장한다. 보증금·상태·포인트·담당자·서명·승인·정산은 온체인 연동 전까지 이 브라우저의 임시 값이다.
// - 이 파일은 store.ts를 import 하지 않는다 (순수 변환 + API 호출).

import type { DraftDto, DraftTaskDto, ProjectDetailDto, WorkingStyleDto } from "@/lib/backend/types";
import { USE_MOCK } from "../solana/config";
import { AI_ROLES, type AiDraftRequest, type AiDraftTask, type AiRole } from "../../server/ai/contract";

import { shortWallet, toDateInput } from "./format";
import type { DraftInput } from "./rules";
import type { ProjectView, TaskView } from "../solana/types";

import type { AiDraft, ChainProject, Project, Role, Task, TaskStatus, WorkingStyle } from "./types";

/** NEXT_PUBLIC_USE_MOCK=false면 실제 지갑 세션은 서버를 쓴다. 데모 지갑은 항상 목업 */
export const SERVICE_ENABLED = !USE_MOCK;

/** AI 초안 최소 개수 = 팀원 수 (모든 팀원에게 태스크가 하나 이상 필요) */
export function minDraftCount(memberCount: number, floor: number): number {
  return Math.max(floor, memberCount);
}

// ---------- 서버 → 앱 ----------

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

/** 온체인 계정(bigint) → 앱 저장용 요약(문자열 금액) */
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

/** 이름·설명·업무 성향·초안·변경 요청 등 오프체인 값만 덮어쓴다 (온체인 값은 건드리지 않는다) */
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
 * 서버 오프체인 데이터 + 온체인 계정 → 화면용 Project.
 * - view === undefined: 온체인 조회 전·실패 → 마지막으로 알던 온체인 값을 유지 (처음이면 chain undefined = 로딩)
 * - view === null: 온체인 계정 없음 → chain null (미확정). 입금·상태를 지어내지 않는다
 * - view 있음: 상태·마감·멤버·입금·서명·담당자·포인트·제출·승인·환급·정산을 온체인 값으로 채운다
 * DB와 온체인은 Project PDA / Task PDA(또는 index)로 잇는다. 화면 경로의 id는 DB uuid 그대로다.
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

  // 멤버: 온체인 순서(승인 비트마스크 index) 그대로. 모집 중에는 초대만 수락하고 아직 입금하지 않은 사람을 미입금으로 덧붙인다
  const nameOf = (w: string) => d.members.find((m) => m.wallet === w)?.displayName ?? shortWallet(w);
  const styleOf = (w: string) => (d.workingStyles[w] ? styleFromDto(d.workingStyles[w]) : null);
  p.members = c.members.map((m) => ({ wallet: m.wallet, name: nameOf(m.wallet), paid: BigInt(m.deposited) > 0n, signed: m.signed, claimed: m.claimed, workingStyle: styleOf(m.wallet) }));
  if (c.status === "recruiting") {
    for (const m of d.members) {
      if (!p.members.some((x) => x.wallet === m.wallet)) p.members.push({ wallet: m.wallet, name: m.displayName, paid: false, signed: false, claimed: false, workingStyle: styleOf(m.wallet) });
    }
  }

  // 태스크: 온체인 Task + DB 내용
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
  // 합의 단계: 아직 온체인에 없는 DB 태스크(초안·실패)도 보여 준다. 담당자·포인트는 이 브라우저에서 입력한 값만 쓴다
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

// ---------- 앱 → 서버 ----------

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
 * AI 요청. 팀원은 순서대로 m1..mN 별칭으로만 보낸다 (지갑 주소·이름은 보내지 않는다).
 * aliases: 별칭 → 지갑 (응답을 되돌릴 때 이 브라우저에서만 쓴다)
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
      // AI 검증은 날짜 단위(마감일 > 오늘)다. 시연용처럼 오늘 끝나는 프로젝트는 내일을 계획 마감일로 보낸다 (태스크 마감일 = 오늘)
      project: { name: p.name, description: p.description, brief: input.brief, deadline: toDateInput(p.deadline) > toDateInput(now) ? toDateInput(p.deadline) : toDateInput(now + 86_400_000), today: toDateInput(now) },
      members,
      count: input.count,
      approach: input.approach,
    },
    aliases,
  };
}

/** AI 응답 → 앱 Task. 담당자는 별칭을 지갑으로 되돌린다 */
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

/** 초대 링크 (서비스 모드). 데모는 예전 표시용 주소를 쓴다 */
export function inviteUrl(code: string, origin: string): string {
  return `${origin}/invite/${code}`;
}
