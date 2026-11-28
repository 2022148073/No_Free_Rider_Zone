"use client";

// 화면 목업 상태 저장소. 소유자: C
// - 모듈 전역 상태 + useSyncExternalStore. 서버 렌더에서는 null이라 하이드레이션 불일치가 없다.
// - localStorage에 저장해 새로고침·라우트 이동 후에도 유지한다 (실패해도 메모리로 동작).
// - 실제 지갑·체인은 쓰지 않는다. 팀원의 행동(입금·서명·검토)은 *simulate* 액션으로 흉내 낸다.

import { useSyncExternalStore } from "react";

import { slugify, USDC } from "./format";
import {
  approvalCount,
  canTakeOver,
  generateDraft,
  hasReviewed,
  requiredApprovals,
  type DraftInput,
} from "./rules";
import { DEMO_TEAMMATES, DEMO_VERSION, demoMember, ME, seedState } from "./seed";
import type { DemoState, Member, Project, ProjectFilter, Submission, Task, WorkingStyle } from "./types";

const STORAGE_KEY = "nfrz-demo-state";
const DAY = 86_400_000;

// ---------- 저장소 ----------

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function load(): DemoState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as DemoState;
      if (parsed?.version === DEMO_VERSION) return parsed;
    }
  } catch {
    // 저장소 접근 불가 → 시드로 시작
  }
  return seedState(Date.now());
}

function getSnapshot(): DemoState {
  if (state === null) state = load();
  return state;
}

function getServerSnapshot(): DemoState | null {
  return null;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function commit(next: DemoState) {
  state = next;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // 저장 실패는 무시 (메모리 상태는 유지)
  }
  listeners.forEach((l) => l());
}

function update(fn: (draft: DemoState) => void) {
  const next = structuredClone(getSnapshot());
  fn(next);
  commit(next);
}

function updateProject(id: string, fn: (p: Project, s: DemoState) => void) {
  update((s) => {
    const p = s.projects.find((x) => x.id === id);
    if (p) fn(p, s);
  });
}

/** 현재 목업 상태 (테스트·이벤트 핸들러용. 렌더에서는 useDemo를 쓴다) */
export function getDemoState(): DemoState {
  return getSnapshot();
}

/** 목업 상태. 서버·첫 하이드레이션 렌더에서는 null */
export function useDemo(): DemoState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// ---------- 현재 시각 (카운트다운용, 30초마다 갱신) ----------

let now = 0;
const nowListeners = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;

function subscribeNow(listener: () => void) {
  nowListeners.add(listener);
  if (!timer) {
    timer = setInterval(() => {
      now = Date.now();
      nowListeners.forEach((l) => l());
    }, 30_000);
  }
  return () => {
    nowListeners.delete(listener);
    if (!nowListeners.size && timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}

function getNow() {
  if (now === 0) now = Date.now();
  return now;
}

export function useNow(): number {
  return useSyncExternalStore(subscribeNow, getNow, () => 0);
}

// ---------- 토스트 ----------

let toast: string | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;
const toastListeners = new Set<() => void>();

export function notify(message: string) {
  toast = message;
  toastListeners.forEach((l) => l());
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toast = null;
    toastListeners.forEach((l) => l());
  }, 3500);
}

export function useToast(): string | null {
  return useSyncExternalStore(
    (l) => {
      toastListeners.add(l);
      return () => toastListeners.delete(l);
    },
    () => toast,
    () => null,
  );
}

// ---------- 세션 이름 ----------

/** 세션 사용자의 표시 이름. 데모 지갑은 시드 이름(Minji), 실제 지갑은 처음 연결 때 입력한 이름 */
export function sessionName(s: DemoState): string {
  if (!s.wallet || s.wallet === ME.wallet) return ME.name;
  return s.profiles?.[s.wallet]?.name ?? ME.name;
}

/** 실제 지갑으로 연결했는데 아직 이름을 정하지 않았는지 */
export function needsDisplayName(s: DemoState): boolean {
  return !!s.wallet && s.wallet !== ME.wallet && !s.profiles?.[s.wallet];
}

/** 목업 데이터의 "나"(ME 멤버)를 세션 이름으로 바꾼다. 체인 연동 전까지 데이터상 나는 항상 ME다 */
function applySessionName(s: DemoState) {
  const name = sessionName(s);
  for (const p of s.projects) for (const m of p.members) if (m.wallet === ME.wallet) m.name = name;
}

// ---------- 내부 헬퍼 ----------

function rid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

export function newTaskId() {
  return rid("t");
}

function meIn(p: Project): Member | undefined {
  return p.members.find((m) => m.wallet === ME.wallet);
}

function others(p: Project): Member[] {
  return p.members.filter((m) => m.wallet !== ME.wallet);
}

/** 데모용 "무임승차자": 나를 뺀 마지막 멤버. 시뮬레이션에서 아무것도 하지 않는다 */
function freeRider(p: Project): Member | undefined {
  const o = others(p);
  return o.length > 1 ? o[o.length - 1] : undefined;
}

function submissionFor(task: Task, at: number): Submission {
  return {
    checked: task.criteria.map((_, i) => i),
    url: `https://docs.example/${slugify(task.title)}`,
    note: `${task.title} is ready for team review.`,
    fileName: null,
    at,
  };
}

/** 나와 담당자를 제외한 팀원이 승인한 것으로 채운다. 기준을 채우면 완료 */
function simulateApprovals(p: Project, task: Task, at: number) {
  const need = requiredApprovals(p);
  for (const m of p.members) {
    if (approvalCount(task) >= need) break;
    if (m.wallet === task.assignee || m.wallet === ME.wallet || hasReviewed(task, m.wallet)) continue;
    task.reviews.push({ reviewer: m.wallet, decision: "approved", reason: "", at });
  }
  completeIfApproved(p, task, at);
}

function completeIfApproved(p: Project, task: Task, at: number) {
  if (approvalCount(task) >= requiredApprovals(p)) {
    task.status = "done";
    task.doneAt = at;
    task.approvedBy = task.reviews.filter((r) => r.decision === "approved").map((r) => r.reviewer);
  }
}

/** 서명 완료 → 진행 시작. 팀원 진행 상황을 데모용으로 채운다 */
function activate(p: Project, at: number) {
  p.status = "active";
  for (const t of p.tasks) {
    Object.assign(t, { status: "ready", submission: null, reviews: [], feedback: null, doneAt: null, approvedBy: [] });
  }
  const rider = freeRider(p);
  others(p).forEach((m, i) => {
    if (m.wallet === rider?.wallet) return;
    const ts = p.tasks.filter((t) => t.assignee === m.wallet);
    ts.forEach((t, j) => {
      if (i === 0 && j === 0) {
        // 첫 번째 팀원의 첫 태스크: 제출 + 1명 승인 → 내 검토(S13)를 기다린다
        t.status = "review";
        t.submission = submissionFor(t, at - DAY / 2);
        const reviewer = p.members.find((x) => x.wallet !== t.assignee && x.wallet !== ME.wallet && x.wallet !== rider?.wallet)
          ?? p.members.find((x) => x.wallet !== t.assignee && x.wallet !== ME.wallet);
        if (reviewer && approvalCount(t) + 1 < requiredApprovals(p)) {
          t.reviews.push({ reviewer: reviewer.wallet, decision: "approved", reason: "", at: at - DAY / 4 });
        }
      } else {
        t.status = "progress";
      }
    });
  });
}

// ---------- 액션 ----------

export interface CreateProjectInput {
  name: string;
  description: string;
  depositUnits: number;
  teamSize: number;
  deadlineDays: number;
  depositWindowHours: number;
}

export const actions = {
  /**
   * 세션 시작. address = 실제 지갑 주소(S1에서 지갑 연결) 또는 생략 시 데모 지갑.
   * 화면 데이터의 "나"는 지갑과 관계없이 시드의 Minji(ME)다 — 체인 연동 전까지 목업 데이터를 그대로 쓰기 위함.
   */
  connect(address: string = ME.wallet) {
    update((s) => {
      s.wallet = address;
      applySessionName(s);
    });
  },

  /** 지갑의 표시 이름 저장 (처음 연결 시). 현재 세션 지갑이면 화면의 "나"에도 바로 반영 */
  setDisplayName(address: string, name: string) {
    update((s) => {
      s.profiles = { ...s.profiles, [address]: { name: name.trim() } };
      applySessionName(s);
    });
  },

  disconnect() {
    update((s) => void (s.wallet = null));
  },

  /** 데모 데이터를 처음 상태로 되돌린다 (연결은 유지) */
  reset() {
    const prev = getSnapshot();
    const fresh = seedState(Date.now());
    fresh.wallet = prev.wallet;
    fresh.profiles = prev.profiles;
    applySessionName(fresh);
    commit(fresh);
  },

  setFilter(filter: ProjectFilter) {
    update((s) => void (s.filter = filter));
  },

  // S3
  createProject(input: CreateProjectInput): Project {
    const at = Date.now();
    const project: Project = {
      id: rid("p"),
      name: input.name.trim(),
      description: input.description.trim(),
      leader: ME.wallet,
      depositUnits: input.depositUnits,
      teamSize: input.teamSize,
      createdAt: at,
      depositDeadline: at + input.depositWindowHours * 3_600_000,
      deadline: at + input.deadlineDays * DAY,
      cleanupEndsAt: null,
      status: "recruiting",
      members: [{ ...demoMember(ME), workingStyle: null }],
      tasks: [],
      changeRequests: [],
      inviteCode: `${slugify(input.name)}-${Math.random().toString(36).slice(2, 6)}`,
      draft: null,
    };
    update((s) => {
      project.members[0].name = sessionName(s);
      s.projects.unshift(project);
    });
    return project;
  },

  // S4
  joinProject(id: string) {
    updateProject(id, (p, s) => {
      if (p.status !== "recruiting" || meIn(p) || p.members.length >= p.teamSize) return;
      p.members.push({ ...demoMember(ME), name: sessionName(s), workingStyle: null });
      s.invitations = s.invitations.filter((i) => i.projectId !== id);
    });
  },

  declineInvitation(id: string) {
    update((s) => void (s.invitations = s.invitations.filter((i) => i.projectId !== id)));
  },

  // S5 데모: 남은 자리를 팀원으로 채우고 모두 입금 처리
  simulateDeposits(id: string) {
    updateProject(id, (p) => {
      p.members.forEach((m) => (m.paid = true));
      for (const person of DEMO_TEAMMATES) {
        if (p.members.length >= p.teamSize) break;
        if (!p.members.some((m) => m.wallet === person.wallet)) p.members.push(demoMember(person));
      }
    });
  },

  // S6
  saveWorkingStyle(id: string, style: WorkingStyle) {
    updateProject(id, (p) => {
      const me = meIn(p);
      if (me) me.workingStyle = style;
    });
  },

  // S5 → S7
  startAgreement(id: string) {
    updateProject(id, (p) => {
      if (p.status === "recruiting" && p.members.length === p.teamSize && p.members.every((m) => m.paid)) {
        p.status = "agreement";
      }
    });
  },

  // S7
  saveTask(id: string, task: Task) {
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      const i = p.tasks.findIndex((t) => t.id === task.id);
      if (i >= 0) p.tasks[i] = task;
      else p.tasks.push(task);
    });
  },

  deleteTask(id: string, taskId: string) {
    updateProject(id, (p) => {
      if (p.status === "agreement") p.tasks = p.tasks.filter((t) => t.id !== taskId);
    });
  },

  // S8 → S9
  generateDraft(id: string, input: DraftInput) {
    updateProject(id, (p) => {
      p.draft = { ...input, tasks: generateDraft(p, input, newTaskId), regenerationsLeft: 2 };
    });
  },

  // S9
  regenerateDraft(id: string, mode: "even" | "strengths" | "fewer") {
    updateProject(id, (p) => {
      const d = p.draft;
      if (!d || d.regenerationsLeft <= 0) return;
      const input: DraftInput = mode === "fewer"
        ? { brief: d.brief, count: Math.max(3, d.count - 1), approach: d.approach }
        : { brief: d.brief, count: d.count, approach: mode };
      p.draft = { ...input, tasks: generateDraft(p, input, newTaskId), regenerationsLeft: d.regenerationsLeft - 1 };
    });
  },

  saveDraftTask(id: string, task: Task) {
    updateProject(id, (p) => {
      if (!p.draft) return;
      p.draft.tasks = p.draft.tasks.map((t) => (t.id === task.id ? { ...task, why: "Manually edited assignment" } : t));
    });
  },

  applyDraft(id: string) {
    updateProject(id, (p) => {
      if (p.status !== "agreement" || !p.draft) return;
      p.tasks = p.draft.tasks.map((t) => ({ ...t }));
      p.draft = null;
    });
  },

  // S7 → S10. 데모: 나와 마지막 팀원을 뺀 팀원은 바로 서명한 것으로 둔다
  sendForSignature(id: string) {
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      p.status = "signing";
      const o = others(p);
      p.members.forEach((m) => (m.signed = m.wallet !== ME.wallet && o.length > 1 && m.wallet !== o[o.length - 1].wallet));
    });
  },

  // S10
  sign(id: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      const me = meIn(p);
      if (p.status !== "signing" || !me) return;
      me.signed = true;
      if (p.members.every((m) => m.signed)) activate(p, at);
    });
  },

  simulateSignatures(id: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      if (p.status !== "signing" || !meIn(p)?.signed) return;
      p.members.forEach((m) => (m.signed = true));
      activate(p, at);
    });
  },

  requestChanges(id: string, note: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      if (p.status !== "signing") return;
      p.changeRequests.push({ author: ME.wallet, note: note.trim(), at });
      p.status = "agreement";
      p.members.forEach((m) => (m.signed = false));
    });
  },

  // S12
  startTask(id: string, taskId: string) {
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (t && t.assignee === ME.wallet && t.status === "ready" && (p.status === "active" || p.status === "cleanup")) {
        t.status = "progress";
      }
    });
  },

  submitTask(id: string, taskId: string, submission: Omit<Submission, "at">) {
    const at = Date.now();
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (!t || t.assignee !== ME.wallet || t.status !== "progress") return;
      t.status = "review";
      t.submission = { ...submission, at };
      t.reviews = [];
      t.feedback = null;
    });
  },

  /** 데모: 내 제출을 팀원들이 승인한다 */
  simulateReviews(id: string, taskId: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (t && t.assignee === ME.wallet && t.status === "review") simulateApprovals(p, t, at);
    });
  },

  // S13
  reviewTask(id: string, taskId: string, decision: "approved" | "rejected", reason: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (!t || t.status !== "review" || t.assignee === ME.wallet || hasReviewed(t, ME.wallet)) return;
      if (decision === "rejected") {
        t.status = "progress";
        t.feedback = reason.trim();
        t.reviews = [];
        return;
      }
      t.reviews.push({ reviewer: ME.wallet, decision, reason: "", at });
      completeIfApproved(p, t, at);
    });
  },

  // S11 → S14. 데모: 무임승차자를 뺀 팀원의 남은 일은 마감 전에 끝낸 것으로 둔다
  endWorkPeriod(id: string) {
    const at = Date.now();
    updateProject(id, (p) => {
      if (p.status !== "active") return;
      const rider = freeRider(p);
      for (const t of p.tasks) {
        if (t.assignee === ME.wallet || t.assignee === rider?.wallet) continue;
        if (t.status === "ready" || t.status === "progress") {
          t.status = "review";
          t.submission = submissionFor(t, at - DAY / 3);
          t.reviews = [];
          simulateApprovals(p, t, at);
        }
      }
      p.status = "cleanup";
      p.cleanupEndsAt = at + 2 * DAY;
    });
  },

  // S14
  takeOver(id: string, taskId: string) {
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (!t || !canTakeOver(p, t, ME.wallet)) return;
      t.originalAssignee = t.originalAssignee ?? t.assignee;
      t.assignee = ME.wallet;
      Object.assign(t, { status: "progress", submission: null, reviews: [], feedback: null });
    });
  },

  // S14 → S15
  finalizeSettlement(id: string) {
    updateProject(id, (p) => {
      if (p.status === "cleanup") p.status = "settled";
    });
  },

  // S15
  claim(id: string) {
    updateProject(id, (p) => {
      const me = meIn(p);
      if (p.status === "settled" && me) me.claimed = true;
    });
  },
};

export const DEFAULT_DEPOSIT_UNITS = 10 * USDC;
