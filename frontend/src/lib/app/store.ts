"use client";

// 화면 목업 상태 저장소. 소유자: C
// - 모듈 전역 상태 + useSyncExternalStore. 서버 렌더에서는 null이라 하이드레이션 불일치가 없다.
// - localStorage에 저장해 새로고침·라우트 이동 후에도 유지한다 (실패해도 메모리로 동작).
// - 실제 지갑·체인은 쓰지 않는다. 팀원의 행동(입금·서명·검토)은 *simulate* 액션으로 흉내 낸다.

import { useSyncExternalStore } from "react";

import { api, ApiError } from "../backend/client";
import type { ProjectDetailDto } from "../backend/types";
import { slugify, toDateInput, USDC } from "./format";
import {
  approvalCount,
  canTakeOver,
  DRAFT_MIN,
  generateDraft,
  hasReviewed,
  requiredApprovals,
  type DraftInput,
} from "./rules";
import { DEMO_TEAMMATES, DEMO_VERSION, demoMember, ME as SEED_ME, seedState } from "./seed";
import {
  buildAiRequest,
  draftToDto,
  inviteUrl,
  mergeServerProject,
  minDraftCount,
  SERVICE_ENABLED,
  styleToDto,
  taskContent,
  tasksFromAi,
} from "./service";
import type { DemoState, Member, Person, Project, ProjectFilter, Submission, Task, WorkingStyle } from "./types";

const STORAGE_KEY = "nfrz-demo-state";
/** 서비스 모드는 지갑별로 따로 저장한다 (온체인 임시 값 + 서버 데이터 캐시) */
const serviceKey = (wallet: string) => `nfrz-service-state:${wallet}`;
/** 마지막 세션 (모드·지갑) */
const ACTIVE_KEY = "nfrz-active-session";
const DAY = 86_400_000;

/** 데모 지갑 주소 (시드의 Minji) */
export const DEMO_WALLET = SEED_ME.wallet;

// ---------- 저장소 ----------

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // 저장소 접근 불가
  }
}

function loadDemo(): DemoState {
  const parsed = readJson<DemoState>(STORAGE_KEY);
  if (parsed?.version === DEMO_VERSION && parsed.mode !== "service") return parsed;
  return seedState(Date.now());
}

/** 서비스 모드 상태: 시드 프로젝트·목업 ME 없이 빈 상태에서 서버 데이터로 채운다 */
function loadService(wallet: string): DemoState {
  const parsed = readJson<DemoState>(serviceKey(wallet));
  if (parsed?.version === DEMO_VERSION && parsed.mode === "service") return { ...parsed, wallet };
  return { version: DEMO_VERSION, mode: "service", wallet, profiles: {}, projects: [], invitations: [], filter: "All" };
}

function load(): DemoState {
  const active = readJson<{ mode: string; wallet: string }>(ACTIVE_KEY);
  if (SERVICE_ENABLED && active?.mode === "service" && active.wallet) return loadService(active.wallet);
  return loadDemo();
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
    const service = next.mode === "service" && next.wallet;
    window.localStorage.setItem(service ? serviceKey(next.wallet!) : STORAGE_KEY, JSON.stringify(next));
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify({ mode: service ? "service" : "demo", wallet: next.wallet }));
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
  if (!s.wallet || s.wallet === SEED_ME.wallet) return SEED_ME.name;
  return s.profiles?.[s.wallet]?.name ?? (s.mode === "service" ? "" : SEED_ME.name);
}

/** 실제 지갑으로 연결했는데 아직 이름을 정하지 않았는지 */
export function needsDisplayName(s: DemoState): boolean {
  return !!s.wallet && s.wallet !== SEED_ME.wallet && !s.profiles?.[s.wallet];
}

/** 서비스 모드 세션인지 (실제 지갑 + 서버) */
export function isServiceSession(s: DemoState | null = state): boolean {
  return !!s && s.mode === "service" && !!s.wallet;
}

/** 데이터상 "나"의 지갑. 서비스 모드는 연결된 지갑, 데모·목업은 시드의 ME */
function meWallet(s: DemoState | null = state): string {
  return s && isServiceSession(s) ? s.wallet! : SEED_ME.wallet;
}

/**
 * 화면이 쓰는 "나". 서비스 모드에서는 실제 연결된 지갑과 그 표시 이름, 그 밖에는 시드의 Minji.
 * 값은 저장소 상태를 따라 바뀐다 (상태가 바뀌면 useDemo 구독으로 다시 렌더링된다).
 */
export const ME: Person = {
  get wallet() {
    return meWallet();
  },
  get name() {
    return state ? sessionName(state) || SEED_ME.name : SEED_ME.name;
  },
};

/** 목업 데이터의 "나"(ME 멤버)를 세션 이름으로 바꾼다. 데모·목업에서는 데이터상 나는 항상 시드의 ME다 */
function applySessionName(s: DemoState) {
  const name = sessionName(s);
  const me = meWallet(s);
  if (name) for (const p of s.projects) for (const m of p.members) if (m.wallet === me) m.name = name;
}

/** 서버 저장 실패는 알림으로만 알린다 (화면 상태는 유지) */
function persist(promise: Promise<unknown>, what: string) {
  promise.catch((e: Error) => notify(`${what} was not saved to the server: ${e.message}`));
}

// ---------- 내부 헬퍼 ----------

function rid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

/** 태스크 id. 서비스 모드는 서버 저장용 uuid */
export function newTaskId() {
  return isServiceSession() ? crypto.randomUUID() : rid("t");
}

function meIn(p: Project): Member | undefined {
  return p.members.find((m) => m.wallet === meWallet());
}

function others(p: Project): Member[] {
  return p.members.filter((m) => m.wallet !== meWallet());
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
    if (m.wallet === task.assignee || m.wallet === meWallet() || hasReviewed(task, m.wallet)) continue;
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
  if (isServiceSession()) return; // 서비스 모드: 실제 팀원의 진행을 지어내지 않는다
  const rider = freeRider(p);
  others(p).forEach((m, i) => {
    if (m.wallet === rider?.wallet) return;
    const ts = p.tasks.filter((t) => t.assignee === m.wallet);
    ts.forEach((t, j) => {
      if (i === 0 && j === 0) {
        // 첫 번째 팀원의 첫 태스크: 제출 + 1명 승인 → 내 검토(S13)를 기다린다
        t.status = "review";
        t.submission = submissionFor(t, at - DAY / 2);
        const reviewer = p.members.find((x) => x.wallet !== t.assignee && x.wallet !== meWallet() && x.wallet !== rider?.wallet)
          ?? p.members.find((x) => x.wallet !== t.assignee && x.wallet !== meWallet());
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
  connect(address: string = SEED_ME.wallet) {
    const cur = getSnapshot();
    // 서비스 모드: 실제 지갑마다 따로 저장된 상태(시드 없음)로 바꾼다
    if (SERVICE_ENABLED && address !== SEED_ME.wallet) {
      if (cur.mode !== "service" || cur.wallet !== address) commit(loadService(address));
      return;
    }
    // 데모·목업: 서비스 모드에서 넘어오면 데모 상태를 다시 읽는다
    const next = cur.mode === "service" ? loadDemo() : structuredClone(cur);
    next.wallet = address;
    applySessionName(next);
    commit(next);
  },

  /** 지갑의 표시 이름 저장 (처음 연결 시). 현재 세션 지갑이면 화면의 "나"에도 바로 반영 */
  setDisplayName(address: string, name: string) {
    update((s) => {
      s.profiles = { ...s.profiles, [address]: { name: name.trim() } };
      applySessionName(s);
    });
  },

  /** 서비스 모드는 서버(DB)에 먼저 저장하고 성공하면 반영한다. 실패하면 예외 */
  async saveDisplayName(address: string, name: string) {
    if (isServiceSession() && getSnapshot().wallet === address) {
      try {
        await api.saveProfile(name.trim());
      } catch (e) {
        // 서버(DB·세션 키)가 설정되지 않았으면 이 브라우저에만 저장하고 알린다. 그 밖의 오류는 화면에 보여 준다
        if (!(e instanceof ApiError && (e.status === 503 || e.status === 0))) throw e;
        notify("Server unavailable — your name is saved in this browser only.");
      }
    }
    actions.setDisplayName(address, name);
  },

  disconnect() {
    const cur = getSnapshot();
    if (cur.mode === "service") {
      const demo = loadDemo();
      demo.wallet = null;
      commit(demo);
      return;
    }
    update((s) => void (s.wallet = null));
  },

  /**
   * 서비스 모드: 서버의 오프체인 데이터(내가 멤버인 프로젝트)를 불러와 합친다.
   * 온체인 값은 연동 전까지 로컬 임시 값을 유지한다.
   */
  async syncFromServer(profileName?: string | null) {
    if (!isServiceSession()) return;
    const wallet = getSnapshot().wallet!;
    const list = await api.listProjects();
    const details: ProjectDetailDto[] = await Promise.all(list.map((p) => api.project(p.id)));
    if (getSnapshot().wallet !== wallet) return; // 그사이 지갑이 바뀜
    update((s) => {
      if (profileName) s.profiles = { ...s.profiles, [wallet]: { name: profileName } };
      const ids = new Set(details.map((d) => d.id));
      // 서버에 없는 로컬 프로젝트(접근 권한을 잃었거나 지워짐)는 지운다
      s.projects = s.projects.filter((p) => ids.has(p.id));
      for (const d of details) {
        const i = s.projects.findIndex((p) => p.id === d.id);
        const merged = mergeServerProject(i >= 0 ? s.projects[i] : undefined, d);
        if (i >= 0) s.projects[i] = merged;
        else s.projects.unshift(merged);
      }
      applySessionName(s);
    });
  },

  /** 서비스 모드: 초대 링크 수락 → 프로젝트 오프체인 데이터를 받아 온다. 프로젝트 id를 돌려준다 */
  async acceptInvite(code: string): Promise<string> {
    const { projectId } = await api.acceptInvite(code);
    const d = await api.project(projectId);
    update((s) => {
      const i = s.projects.findIndex((p) => p.id === projectId);
      const merged = mergeServerProject(i >= 0 ? s.projects[i] : undefined, d);
      if (i >= 0) s.projects[i] = merged;
      else s.projects.unshift(merged);
      applySessionName(s);
    });
    return projectId;
  },

  /** 데모 데이터를 처음 상태로 되돌린다 (연결은 유지) */
  reset() {
    if (isServiceSession()) return; // 서비스 모드에는 시드가 없다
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

  /**
   * S3 (서비스 모드): 서버에 프로젝트 초안(이름·설명, project_id·PDA·meta_hash)을 만들고 초대 링크를 발급한다.
   * 보증금·인원·마감은 온체인 create_project 인자라 서버에 저장하지 않고 이 브라우저에 임시로 둔다.
   */
  async createProjectService(input: CreateProjectInput, origin: string): Promise<Project & { inviteUrl: string }> {
    const dto = await api.createProject(input.name.trim(), input.description.trim());
    const invite = await api.createInvite(dto.id, Math.min(5, Math.max(1, input.teamSize - 1)), 72);
    const at = Date.now();
    const project: Project = {
      id: dto.id,
      name: dto.name,
      description: dto.description,
      leader: dto.leader,
      depositUnits: input.depositUnits,
      teamSize: input.teamSize,
      createdAt: at,
      depositDeadline: at + input.depositWindowHours * 3_600_000,
      deadline: at + input.deadlineDays * DAY,
      cleanupEndsAt: null,
      status: "recruiting",
      members: [{ wallet: dto.leader, name: sessionName(getSnapshot()), paid: false, signed: false, claimed: false, workingStyle: null }],
      tasks: [],
      changeRequests: [],
      inviteCode: invite.code,
      draft: null,
    };
    update((s) => void s.projects.unshift(project));
    return { ...project, inviteUrl: inviteUrl(invite.code, origin) };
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

  // S5 데모: 남은 자리를 팀원으로 채우고 모두 입금 처리 (서비스 모드: 가짜 팀원 없이 지금 멤버의 입금만 흉내 낸다)
  simulateDeposits(id: string) {
    updateProject(id, (p) => {
      p.members.forEach((m) => (m.paid = true));
      if (isServiceSession()) {
        p.teamSize = Math.max(2, p.members.length);
        return;
      }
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
    if (isServiceSession()) persist(api.saveWorkingStyle(id, styleToDto(style)), "Working style");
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
    // 내용만 서버에 저장한다 (담당자·포인트는 온체인 create_task/update_task 인자)
    if (isServiceSession()) persist(api.saveTask(id, task.id, taskContent(task)), "Task");
  },

  deleteTask(id: string, taskId: string) {
    updateProject(id, (p) => {
      if (p.status === "agreement") p.tasks = p.tasks.filter((t) => t.id !== taskId);
    });
    if (isServiceSession()) persist(api.deleteTask(id, taskId), "Task deletion");
  },

  /**
   * S8 → S9. 데모·목업은 로컬 규칙(generateDraft), 서비스 모드는 서버의 AI API.
   * AI가 실패하면 예외를 던진다 — 로컬 템플릿 결과로 대신하지 않는다.
   */
  async requestDraft(id: string, input: DraftInput, regenerationsLeft = 2) {
    if (!isServiceSession()) {
      actions.generateDraft(id, input);
      return;
    }
    const p = getSnapshot().projects.find((x) => x.id === id);
    if (!p) return;
    const { req, aliases } = buildAiRequest(p, input, Date.now());
    const res = await api.aiDraft(req);
    let draft: NonNullable<Project["draft"]> = { ...input, tasks: tasksFromAi(res.tasks, aliases, newTaskId), regenerationsLeft, model: res.model, serverId: null, edited: false };
    try {
      const saved = await api.saveDraft(id, draftToDto(draft));
      draft = { ...draft, serverId: saved.id };
    } catch (e) {
      notify(`AI draft was not saved to the server: ${(e as Error).message}`);
    }
    updateProject(id, (q) => {
      if (q.status === "agreement") q.draft = draft;
    });
  },

  /** S9 재생성 (남은 횟수 1 차감). 서비스 모드는 AI를 다시 호출한다 */
  async requestRegenerate(id: string, mode: "even" | "strengths" | "fewer") {
    if (!isServiceSession()) {
      actions.regenerateDraft(id, mode);
      return;
    }
    const p = getSnapshot().projects.find((x) => x.id === id);
    const d = p?.draft;
    if (!p || !d || d.regenerationsLeft <= 0) return;
    const min = minDraftCount(p.members.length, DRAFT_MIN);
    const input: DraftInput = mode === "fewer" ? { brief: d.brief, count: Math.max(min, d.count - 1), approach: d.approach } : { brief: d.brief, count: d.count, approach: mode };
    await actions.requestDraft(id, input, d.regenerationsLeft - 1);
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
        ? { brief: d.brief, count: Math.max(minDraftCount(p.members.length, DRAFT_MIN), d.count - 1), approach: d.approach }
        : { brief: d.brief, count: d.count, approach: mode };
      p.draft = { ...input, tasks: generateDraft(p, input, newTaskId), regenerationsLeft: d.regenerationsLeft - 1 };
    });
  },

  saveDraftTask(id: string, task: Task) {
    updateProject(id, (p) => {
      if (!p.draft) return;
      p.draft.tasks = p.draft.tasks.map((t) => (t.id === task.id ? { ...task, why: "Manually edited assignment" } : t));
      p.draft.edited = true;
    });
    const d = getSnapshot().projects.find((p) => p.id === id)?.draft;
    if (isServiceSession() && d?.serverId) persist(api.saveDraft(id, draftToDto(d)), "Draft edit");
  },

  /** 초안을 합의서 편집(S7)에 적용한다. 온체인 등록·팀 합의를 대신하지 않는다 */
  applyDraft(id: string) {
    const before = getSnapshot().projects.find((p) => p.id === id);
    const draft = before?.status === "agreement" ? before.draft : null;
    updateProject(id, (p) => {
      if (p.status !== "agreement" || !p.draft) return;
      p.tasks = p.draft.tasks.map((t) => ({ ...t }));
      p.draft = null;
    });
    if (isServiceSession() && draft) {
      if (draft.serverId) persist(api.closeDraft(id, draft.serverId, "applied"), "Draft status");
      for (const t of before!.tasks) if (!draft.tasks.some((d) => d.id === t.id)) persist(api.deleteTask(id, t.id), "Task deletion");
      for (const t of draft.tasks) persist(api.saveTask(id, t.id, taskContent(t)), "Task");
    }
  },

  // S7 → S10. 데모: 나와 마지막 팀원을 뺀 팀원은 바로 서명한 것으로 둔다
  sendForSignature(id: string) {
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      p.status = "signing";
      const o = others(p);
      // 데모: 일부 팀원이 이미 서명한 것으로 둔다. 서비스 모드는 아무도 서명하지 않은 상태로 시작한다
      p.members.forEach((m) => (m.signed = !isServiceSession() && m.wallet !== ME.wallet && o.length > 1 && m.wallet !== o[o.length - 1].wallet));
    });
    const p = getSnapshot().projects.find((x) => x.id === id);
    if (isServiceSession() && p?.status === "signing") {
      // 합의서 오프체인 상세 저장 (agreement_hash 원문). 보증금·마감은 온체인 연동 전까지 로컬 임시 값이다
      persist(
        api.createAgreement(id, {
          depositLamports: String(p.depositUnits),
          teamSize: p.teamSize,
          deadline: Math.floor(p.deadline / 1000),
          cleanupPeriod: 2 * 86_400,
          tasks: p.tasks.map((t, index) => ({ index, assignee: t.assignee, points: t.points, taskId: t.id })),
          terms: [`Points total ${p.tasks.reduce((n, t) => n + t.points, 0)}`, "Tasks are approved by 2/3 of the other members", `Work deadline ${toDateInput(p.deadline)}`],
        }),
        "Agreement",
      );
    }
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
    if (isServiceSession() && note.trim()) persist(api.requestChanges(id, note.trim()), "Change request");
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
    if (isServiceSession()) {
      // 증빙은 서버에 저장하고 받은 id를 붙인다 (검토 사유를 이 제출에 연결)
      const saved = api.submit(id, taskId, { url: submission.url, note: submission.note, fileName: submission.fileName, checked: submission.checked }).then((sub) =>
        updateProject(id, (p) => {
          const t = p.tasks.find((x) => x.id === taskId);
          if (t?.submission && !t.submission.id) t.submission.id = sub.id;
        }),
      );
      persist(saved, "Submission");
    }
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
    const submissionId = getSnapshot().projects.find((p) => p.id === id)?.tasks.find((t) => t.id === taskId)?.submission?.id;
    if (isServiceSession() && submissionId) persist(api.review(id, taskId, { submissionId, decision, reason: reason.trim() }), "Review");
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
      // 서비스 모드는 팀원의 남은 일을 지어내지 않는다
      for (const t of isServiceSession() ? [] : p.tasks) {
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
