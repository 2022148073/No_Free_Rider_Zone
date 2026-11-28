// 서비스 모드(실제 지갑 + 서버)에서 목업 저장소와 서버 API를 잇는 변환 함수. 소유자: C
// - 서버에는 오프체인 데이터만 저장한다. 보증금·상태·포인트·담당자·서명·승인·정산은 온체인 연동 전까지 이 브라우저의 임시 값이다.
// - 이 파일은 store.ts를 import 하지 않는다 (순수 변환 + API 호출).

import type { DraftDto, DraftTaskDto, ProjectDetailDto, WorkingStyleDto } from "@/lib/backend/types";
import { USE_MOCK } from "../solana/config";
import { AI_ROLES, type AiDraftRequest, type AiDraftTask, type AiRole } from "../../server/ai/contract";

import { toDateInput } from "./format";
import type { DraftInput } from "./rules";
import type { AiDraft, Project, Role, Task, WorkingStyle } from "./types";

const DAY = 86_400_000;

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

/**
 * 서버의 오프체인 데이터를 로컬 프로젝트에 합친다.
 * 오프체인 값(이름·설명·멤버 이름·업무 성향·태스크 내용·초안·변경 요청·제출 증빙)은 서버 것을 쓰고,
 * 온체인 값(상태·입금·서명·포인트·담당자·승인)은 로컬 임시 값을 그대로 둔다. 처음 보는 프로젝트는 기본값(모집 중, 미입금)으로 시작한다.
 */
export function mergeServerProject(local: Project | undefined, d: ProjectDetailDto): Project {
  const created = Date.parse(d.createdAt);
  const p: Project = local
    ? structuredClone(local)
    : {
        id: d.id,
        name: d.name,
        description: d.description,
        leader: d.leader,
        depositUnits: 0,
        teamSize: Math.max(2, d.members.length),
        createdAt: created,
        depositDeadline: created + 2 * DAY,
        deadline: created + 14 * DAY,
        cleanupEndsAt: null,
        status: "recruiting",
        members: [],
        tasks: [],
        changeRequests: [],
        inviteCode: "",
        draft: null,
      };
  p.name = d.name;
  p.description = d.description;
  p.leader = d.leader;
  p.members = d.members.map((m) => {
    const old = p.members.find((x) => x.wallet === m.wallet);
    const style = d.workingStyles[m.wallet];
    return {
      wallet: m.wallet,
      name: m.displayName,
      paid: old?.paid ?? false,
      signed: old?.signed ?? false,
      claimed: old?.claimed ?? false,
      workingStyle: style ? styleFromDto(style) : (old?.workingStyle ?? null),
    };
  });
  p.teamSize = Math.max(p.teamSize, p.members.length);

  for (const t of d.tasks) {
    // 확정 후 수정안이 있으면 편집 화면에는 수정안을 보여 준다
    const content = { title: t.title, description: t.description, criteria: t.criteria, due: t.due, hours: t.hours, why: t.why, ...t.pending?.content };
    const old = p.tasks.find((x) => x.id === t.id);
    if (old) Object.assign(old, content);
    else p.tasks.push({ ...blankTask(t.id), ...content });
  }

  if (d.draft && p.draft?.serverId !== d.draft.id) p.draft = draftFromDto(d.draft);
  p.changeRequests = d.changeRequests.map((c) => ({ author: c.author, note: c.note, at: Date.parse(c.createdAt) }));

  for (const t of p.tasks) {
    const subs = d.submissions.filter((s) => s.taskId === t.id);
    const latest = subs[subs.length - 1];
    if (!latest) continue;
    if (!t.submission || t.submission.id === latest.id || !t.submission.id) {
      t.submission = { id: latest.id, checked: latest.checked, url: latest.url, note: latest.note, fileName: latest.fileName, at: Date.parse(latest.createdAt) };
    }
    const rejected = latest.reviews.find((r) => r.decision === "rejected");
    if (rejected && !t.feedback) t.feedback = rejected.reason;
  }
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
      project: { name: p.name, description: p.description, brief: input.brief, deadline: toDateInput(p.deadline), today: toDateInput(now) },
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
