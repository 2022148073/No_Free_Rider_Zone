"use client";

// 화면 목업 상태 저장소. 소유자: C
// - 모듈 전역 상태 + useSyncExternalStore. 서버 렌더에서는 null이라 하이드레이션 불일치가 없다.
// - localStorage에 저장해 새로고침·라우트 이동 후에도 유지한다 (실패해도 메모리로 동작).
// - 실제 지갑·체인은 쓰지 않는다. 팀원의 행동(입금·서명·검토)은 *simulate* 액션으로 흉내 낸다.

import { useSyncExternalStore } from "react";

import { api, ApiError } from "../backend/client";
import type { ProjectDetailDto } from "../backend/types";
import { errorMessage, NfrzError } from "../solana/errors";
import { agreementHashFromChain } from "../solana/hash";
import { NFR_LIMITS, type NfrzApi, type ProjectView, type TaskView } from "../solana/types";
import { setAmountUnit, slugify, toDateInput, USDC } from "./format";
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
import type { DemoState, Member, Person, Project, ProjectFilter, Submission, SyncJob, Task, WorkingStyle } from "./types";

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
  if (state === null) {
    state = load();
    setAmountUnit(state.mode === "service" ? "SOL" : "USDC");
  }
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
  // 금액 단위: 서비스 모드 = lamports(SOL), 데모·목업 = micro-USDC
  setAmountUnit(next.mode === "service" ? "SOL" : "USDC");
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

// ---------- 서비스 모드: 온체인 연동 ----------
// 순서: 오프체인 내용 저장(서버) → 지갑 트랜잭션 → 서버 확정(/api/sync가 온체인을 직접 확인) → 온체인 재조회.
// 서버 확정이 실패해도 트랜잭션은 다시 보내지 않는다 (pendingSyncs에 넣고 확정만 재시도).

/** 정리 기간 (초). 목업과 같은 2일 */
const CLEANUP_SECS = 2 * 86_400;

let chainApi: NfrzApi | null = null;
/** AppShell(ServiceAuth)이 연결된 지갑으로 만든 NfrzApi를 넘긴다 */
export function setChainApi(next: NfrzApi | null) {
  chainApi = next;
}
function chain(): NfrzApi {
  if (!chainApi) throw new NfrzError("WalletNotConnected");
  return chainApi;
}

function findProject(id: string): Project | undefined {
  return getSnapshot().projects.find((p) => p.id === id);
}

function onChainPda(p: Project | undefined): string {
  if (!p?.pda || !p.chain) throw new NfrzError("NotFound", "This project is not on-chain yet.");
  return p.pda;
}

/** 온체인 Project·Task 조회. RPC 실패면 undefined (마지막으로 알던 값 유지) */
async function loadChain(pda: string): Promise<[ProjectView | null | undefined, TaskView[]]> {
  if (!chainApi) return [undefined, []];
  try {
    const view = await chainApi.getProject(pda);
    return [view, view ? await chainApi.listTasks(pda) : []];
  } catch {
    return [undefined, []];
  }
}

function upsert(s: DemoState, d: ProjectDetailDto, view: ProjectView | null | undefined, tasks: TaskView[]) {
  const i = s.projects.findIndex((p) => p.id === d.id);
  const merged = mergeServerProject(i >= 0 ? s.projects[i] : undefined, d, view, tasks);
  if (i >= 0) s.projects[i] = merged;
  else s.projects.unshift(merged);
}

/** 프로젝트 하나를 서버(오프체인) + 온체인에서 다시 읽는다 */
async function refreshProject(id: string) {
  const d = await api.project(id);
  const [view, tasks] = await loadChain(d.projectPda);
  update((s) => {
    upsert(s, d, view, tasks);
    applySessionName(s);
  });
}

const sameJob = (a: SyncJob, b: SyncJob) => a.kind === b.kind && a.id === b.id && a.txSignature === b.txSignature;
function queueJob(job: SyncJob) {
  update((s) => void (s.pendingSyncs = [...(s.pendingSyncs ?? []).filter((j) => !sameJob(j, job)), job]));
}
function dropJob(job: SyncJob) {
  if (getSnapshot().pendingSyncs?.some((j) => sameJob(j, job))) update((s) => void (s.pendingSyncs = s.pendingSyncs!.filter((j) => !sameJob(j, job))));
}

/** 서버 확정. 409(아직 온체인 미확인)·네트워크 오류면 큐에 남겨 나중에 다시 확인, 그 밖의 거부는 버리고 알린다 */
async function syncTx(job: SyncJob): Promise<boolean> {
  try {
    if (job.removed) await api.sync({ kind: job.kind, id: job.id, action: "removed", txSignature: job.txSignature });
    else {
      await api.sync({ kind: job.kind, id: job.id, action: "sent", txSignature: job.txSignature, taskIndex: job.taskIndex, version: job.version });
      await api.sync({ kind: job.kind, id: job.id, action: "confirm", version: job.version });
    }
    dropJob(job);
    return true;
  } catch (e) {
    const retry = e instanceof ApiError && (e.status === 409 || e.status === 0 || e.status >= 500);
    if (retry) queueJob(job);
    else {
      dropJob(job);
      notify(`Server could not record the transaction: ${(e as Error).message}`);
    }
    return false;
  }
}

/** 트랜잭션 + 알림 (+ 서버 확정). 확인 지연(TxTimeout)이면 서명으로 확정만 나중에 재시도한다 */
async function sendTx(label: string, run: () => Promise<string>, job?: Omit<SyncJob, "txSignature">): Promise<string> {
  notify(`${label}: approve in your wallet…`);
  let sig: string;
  try {
    sig = await run();
  } catch (e) {
    if (e instanceof NfrzError && e.code === "TxTimeout") {
      if (job && e.signature) queueJob({ ...job, txSignature: e.signature });
      notify(`${label}: sent, still confirming. It will be checked again — don't resend.`);
    } else notify(`${label} failed: ${errorMessage(e)}`);
    throw shown(e);
  }
  notify(`${label}: confirmed on-chain.`);
  if (job) await syncTx({ ...job, txSignature: sig });
  return sig;
}

/** 이미 알림으로 보여 준 오류 (같은 오류를 두 번 알리지 않는다) */
const SHOWN = new WeakSet<object>();
function shown<E>(e: E): E {
  if (e && typeof e === "object") SHOWN.add(e);
  return e;
}

/**
 * 화면이 await 하지 않는 액션용. 트랜잭션 오류는 sendTx가 이미 알렸고,
 * 그 밖의 오류(서버 저장 실패·검증·조회 실패)는 여기서 알린다 — 조용히 실패하지 않게.
 */
function fire(p: Promise<unknown>, label = "Action") {
  void run(p, label);
}

/** await 하는 화면용: 성공하면 true, 실패하면 이유를 알리고 false */
async function run(p: Promise<unknown>, label: string): Promise<boolean> {
  try {
    await p;
    return true;
  } catch (e) {
    if (!(e && typeof e === "object" && SHOWN.has(e))) notify(`${label} failed: ${errorMessage(e)}`);
    return false;
  }
}

/** 진행 중인 동작 (같은 버튼을 다시 눌러 트랜잭션이 두 번 나가지 않게) */
const inFlight = new Set<string>();
function once(key: string, start: () => Promise<boolean>): Promise<boolean> {
  if (inFlight.has(key)) {
    notify("Still waiting for the previous request — check your wallet.");
    return Promise.resolve(false);
  }
  inFlight.add(key);
  return start().finally(() => inFlight.delete(key));
}

/** AI 초안·편집기에서 저장한 태스크 1개를 온체인에 올린다 (새로 만들기 또는 수정) */
async function saveTaskOnChain(id: string, task: Task, label: string) {
  const p = findProject(id);
  const pda = onChainPda(p);
  if (p!.status !== "agreement") throw new NfrzError("InvalidStatus");
  if (!task.assignee || !p!.chain!.members.some((m) => m.wallet === task.assignee)) {
    notify("Assign the task to a member who has deposited on-chain.");
    throw shown(new NfrzError("NotMember"));
  }
  if (!Number.isInteger(task.points) || task.points < 1 || task.points > 100) throw new NfrzError("PointsOutOfRange");
  const isNew = !p!.tasks.find((t) => t.id === task.id)?.chain;
  if (isNew && p!.chain!.taskCount >= NFR_LIMITS.maxTasks) {
    notify(`This project already created ${NFR_LIMITS.maxTasks} tasks on-chain (deleted ones count too). No more tasks can be added.`);
    throw shown(new NfrzError("TooManyTasks"));
  }
  // 화면에는 바로 보여 준다 (온체인 전이면 담당자·포인트는 이 브라우저의 입력값)
  updateProject(id, (q) => {
    const i = q.tasks.findIndex((t) => t.id === task.id);
    if (i >= 0) q.tasks[i] = { ...task, chain: q.tasks[i].chain };
    else q.tasks.push(task);
  });
  const dto = await api.saveTask(id, task.id, taskContent(task));
  const existing = p!.tasks.find((t) => t.id === task.id)?.chain;
  const input = { assignee: task.assignee, points: task.points, contentHash: dto.pending?.hash ?? dto.contentHash };
  if (existing) {
    await sendTx(label, () => chain().updateTask(existing.address, input), dto.pending ? { kind: "task_update", id: task.id } : undefined);
  } else {
    const index = (await chain().getProject(pda))?.taskCount ?? 0;
    notify(`${label}: approve in your wallet…`);
    try {
      const res = await chain().createTask(pda, input);
      notify(`${label}: confirmed on-chain.`);
      await syncTx({ kind: "task", id: task.id, txSignature: res.signature, taskIndex: res.index });
    } catch (e) {
      if (e instanceof NfrzError && e.code === "TxTimeout" && e.signature) queueJob({ kind: "task", id: task.id, txSignature: e.signature, taskIndex: index });
      notify(`${label} failed: ${errorMessage(e)}`);
      throw shown(e);
    }
  }
}

async function removeTaskEverywhere(id: string, t: Task) {
  if (t.chain) {
    const uuidLike = /^[0-9a-f-]{36}$/i.test(t.id);
    await sendTx("Remove task", () => chain().removeTask(t.chain!.address), uuidLike ? { kind: "task", id: t.id, removed: true } : undefined);
  } else {
    await api.deleteTask(id, t.id).catch(() => {});
  }
}

/** 서비스 모드 동작. 상태를 바꾸는 버튼은 모두 실제 트랜잭션을 보내고, 끝나면 온체인을 다시 읽는다 */
const onchain = {
  async createOnChain(id: string) {
    const pc = getSnapshot().pendingCreates?.[id];
    if (!pc) throw new NfrzError("NotFound", "The original deposit settings are not in this browser. Create the project again.");
    const d = await api.project(id);
    const now = Math.floor(Date.now() / 1000);
    notify("Create project & deposit: approve in your wallet…");
    try {
      const res = await chain().createProject({
        projectId: BigInt(d.onchainProjectId),
        metaHash: d.metaHash,
        depositLamports: BigInt(pc.depositLamports),
        teamSize: pc.teamSize,
        depositDeadline: now + pc.windowSecs,
        deadline: now + pc.durationSecs,
        cleanupPeriodSecs: pc.cleanupSecs ?? CLEANUP_SECS,
      });
      if (res.address !== d.projectPda) notify("Warning: on-chain project address differs from the server record.");
      notify("Project created on-chain.");
      await syncTx({ kind: "project", id, txSignature: res.signature });
      update((s) => {
        if (s.pendingCreates) delete s.pendingCreates[id];
      });
    } catch (e) {
      if (e instanceof NfrzError && e.code === "TxTimeout" && e.signature) queueJob({ kind: "project", id, txSignature: e.signature });
      notify(`Create project failed: ${errorMessage(e)}`);
      throw shown(e);
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  async deposit(id: string) {
    const pda = onChainPda(findProject(id));
    await sendTx("Deposit & join", () => chain().joinProject(pda)).finally(() => refreshProject(id).catch(() => {}));
  },

  async lockMembers(id: string) {
    const pda = onChainPda(findProject(id));
    await sendTx("Start agreement", () => chain().lockMembers(pda)).finally(() => refreshProject(id).catch(() => {}));
  },

  async saveTask(id: string, task: Task) {
    await saveTaskOnChain(id, task, "Save task").finally(() => refreshProject(id).catch(() => {}));
  },

  async deleteTask(id: string, taskId: string) {
    const t = findProject(id)?.tasks.find((x) => x.id === taskId);
    if (!t) return;
    await removeTaskEverywhere(id, t).finally(() => refreshProject(id).catch(() => {}));
  },

  /** 초안 적용: 기존 태스크를 지우고 초안 태스크를 하나씩 온체인에 만든다 (태스크마다 지갑 승인) */
  async applyDraft(id: string) {
    const p = findProject(id);
    const draft = p?.draft;
    if (!p || !draft || p.status !== "agreement" || !p.chain) return;
    // 온체인 task_count는 삭제해도 줄지 않는다 → 기존 태스크를 지우기 전에 누적 한도를 먼저 확인
    const after = p.chain.taskCount + draft.tasks.length;
    if (after > NFR_LIMITS.maxTasks) {
      notify(
        `Can't apply this draft: the project has used ${p.chain.taskCount} of ${NFR_LIMITS.maxTasks} on-chain task slots (deleted tasks count too), and the draft needs ${draft.tasks.length} more. Edit the existing tasks instead.`,
      );
      return;
    }
    try {
      for (const t of p.tasks) await removeTaskEverywhere(id, t);
      for (const [i, t] of draft.tasks.entries()) await saveTaskOnChain(id, t, `Add task ${i + 1}/${draft.tasks.length}`);
      if (draft.serverId) await api.closeDraft(id, draft.serverId, "applied").catch(() => {});
      updateProject(id, (q) => void (q.draft = null));
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  /** 합의서 제안: 서버가 온체인 태스크로 해시를 계산해 기록하고, 클라이언트도 같은 값으로 다시 계산해 확인한 뒤 제안한다 */
  async propose(id: string) {
    const p = findProject(id);
    const pda = onChainPda(p);
    try {
      const ag = await api.createAgreement(id, {
        terms: [`Points total 100`, "Tasks are approved by 2/3 of the other members", `Work deadline ${toDateInput(p!.deadline)}`],
      });
      const [view, tasks] = await loadChain(pda);
      if (!view) throw new NfrzError("NotFound", "Could not read the project on-chain.");
      const hash = await agreementHashFromChain(view, tasks);
      if (hash !== ag.agreementHash) throw new NfrzError("AgreementHashMismatch");
      await sendTx("Send for signature", () => chain().proposeAgreement(pda, hash), { kind: "agreement", id, version: ag.version });
    } catch (e) {
      notify(`Send for signature failed: ${errorMessage(e)}`);
      throw shown(e);
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  /** 서명: 온체인 태스크로 해시를 다시 계산해 온체인·서버 합의서와 모두 같을 때만 서명한다 */
  async sign(id: string) {
    const pda = onChainPda(findProject(id));
    try {
      const [view, tasks] = await loadChain(pda);
      if (!view) throw new NfrzError("NotFound", "Could not read the project on-chain.");
      const hash = await agreementHashFromChain(view, tasks);
      // 온체인 해시 = 온체인 태스크로 다시 계산한 해시여야 서명한다. 서버 합의서 기록은 읽을 수 있을 때만 함께 비교
      const d = await api.project(id).catch(() => null);
      if (hash !== view.agreementHash || (d?.agreement && d.agreement.agreementHash !== hash)) {
        notify("The agreement on-chain does not match the current tasks. Don't sign — request changes instead.");
        return;
      }
      await sendTx("Sign agreement", () => chain().signAgreement(pda, hash));
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  async requestChanges(id: string, note: string) {
    const pda = onChainPda(findProject(id));
    try {
      await sendTx("Request changes", () => chain().requestChanges(pda));
      if (note.trim()) await api.requestChanges(id, note.trim()).catch((e: Error) => notify(`Note was not saved: ${e.message}`));
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  async submit(id: string, taskId: string, submission: Omit<Submission, "at">, file?: File | null) {
    const t = findProject(id)?.tasks.find((x) => x.id === taskId);
    if (!t?.chain) throw new NfrzError("NotFound", "This task is not on-chain.");
    try {
      const sub = await api.submit(id, taskId, { url: submission.url, note: submission.note, fileName: submission.fileName, checked: submission.checked });
      // 첨부 파일은 트랜잭션 전에 올린다 (실패하면 제출 트랜잭션을 보내지 않는다)
      if (file) await api.uploadSubmissionFile(id, taskId, sub.id, file);
      await sendTx("Submit task", () => chain().submitTask(t.chain!.address, sub.submissionHash), { kind: "submission", id: sub.id });
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  async review(id: string, taskId: string, decision: "approved" | "rejected", reason: string) {
    const t = findProject(id)?.tasks.find((x) => x.id === taskId);
    if (!t?.chain) throw new NfrzError("NotFound", "This task is not on-chain.");
    try {
      // 사유는 서버에 먼저 저장하고(제출 기록이 있을 때), 투표는 온체인 review_task
      const reviewId = t.submission?.id ? (await api.review(id, taskId, { submissionId: t.submission.id, decision, reason: reason.trim() })).id : null;
      await sendTx(decision === "approved" ? "Approve" : "Request changes", () => chain().reviewTask(t.chain!.address, decision === "approved"), reviewId ? { kind: "review", id: reviewId } : undefined);
    } finally {
      await refreshProject(id).catch(() => {});
    }
  },

  async simple(id: string, label: string, run: (pda: string) => Promise<string>) {
    const pda = onChainPda(findProject(id));
    await sendTx(label, () => run(pda)).finally(() => refreshProject(id).catch(() => {}));
  },

  /** 시작 전 취소·보증금 반환. 아직 취소되지 않았으면 같은 트랜잭션에서 cancel_project → withdraw_deposit */
  async cancelAndWithdraw(id: string) {
    const p = findProject(id);
    const pda = onChainPda(p);
    const me = p!.chain!.members.find((m) => m.wallet === ME.wallet);
    const owed = !!me && BigInt(me.deposited) > 0n && !me.claimed;
    const cancelled = p!.status === "cancelled";
    const run = owed ? () => chain().withdrawDeposit(pda, !cancelled) : () => chain().cancelProject(pda);
    await sendTx(owed ? (cancelled ? "Withdraw deposit" : "Cancel & withdraw deposit") : "Cancel project", run).finally(() => refreshProject(id).catch(() => {}));
  },

  async takeOver(id: string, taskId: string) {
    const t = findProject(id)?.tasks.find((x) => x.id === taskId);
    if (!t?.chain) throw new NfrzError("NotFound", "This task is not on-chain.");
    await sendTx("Take over task", () => chain().takeOverTask(t.chain!.address)).finally(() => refreshProject(id).catch(() => {}));
  },
};

export interface CreateProjectInput {
  name: string;
  description: string;
  depositUnits: number;
  teamSize: number;
  deadlineDays: number;
  depositWindowHours: number;
  /** 서비스 모드: 1인 보증금 (lamports). 있으면 depositUnits 대신 쓴다 */
  depositLamports?: bigint;
  /** 서비스 모드 시연용 시간(초). 있으면 일·시간 단위 대신 쓴다 (실제 온체인 시간 검증을 그대로 받는다) */
  demoTiming?: { depositSecs: number; deadlineSecs: number; cleanupSecs: number };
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
    const chains = await Promise.all(details.map((d) => loadChain(d.projectPda)));
    if (getSnapshot().wallet !== wallet) return; // 그사이 지갑이 바뀜
    update((s) => {
      if (profileName) s.profiles = { ...s.profiles, [wallet]: { name: profileName } };
      const ids = new Set(details.map((d) => d.id));
      // 서버에 없는 로컬 프로젝트(접근 권한을 잃었거나 지워짐)는 지운다
      s.projects = s.projects.filter((p) => ids.has(p.id));
      details.forEach((d, i) => upsert(s, d, chains[i][0], chains[i][1]));
      applySessionName(s);
    });
  },

  /** 서비스 모드 주기적 재조회: 팀원이 다른 브라우저에서 한 입금·서명·제출·승인을 반영하고, 밀린 서버 확정을 다시 시도한다 */
  async poll() {
    if (!isServiceSession()) return;
    for (const job of getSnapshot().pendingSyncs ?? []) await syncTx(job);
    await actions.syncFromServer();
  },

  /** S5 (서비스 모드): 온체인 생성이 안 된 프로젝트를 다시 생성 (팀장) */
  retryCreateOnChain(id: string) {
    fire(onchain.createOnChain(id), "Create project");
  },

  /** S5·S7·S10 (서비스 모드): 시작 전 마감이 지난 프로젝트 취소 + 내 보증금 반환 */
  cancelAndWithdraw(id: string) {
    fire(onchain.cancelAndWithdraw(id), "Cancel & withdraw");
  },

  /** S5 (서비스 모드): 보증금을 넣고 온체인 멤버로 참여 */
  deposit(id: string) {
    fire(onchain.deposit(id), "Deposit");
  },

  /** 서비스 모드: 초대 링크 수락 → 프로젝트 오프체인 데이터를 받아 온다. 프로젝트 id를 돌려준다 */
  async acceptInvite(code: string): Promise<string> {
    const { projectId } = await api.acceptInvite(code);
    await refreshProject(projectId);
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
   * S3 (서비스 모드): 서버에 프로젝트(이름·설명, project_id·PDA·meta_hash)와 초대 링크를 만든 뒤
   * 지갑으로 create_project(보증금 입금)를 보낸다. 트랜잭션이 실패해도 프로젝트는 "온체인 미확정"으로 남고 S5에서 다시 시도한다.
   */
  async createProjectService(input: CreateProjectInput, origin: string): Promise<Project & { inviteUrl: string }> {
    const lamports = input.depositLamports ?? BigInt(input.depositUnits);
    const dto = await api.createProject(input.name.trim(), input.description.trim());
    const invite = await api.createInvite(dto.id, Math.min(5, Math.max(1, input.teamSize - 1)), 72);
    update((s) => {
      s.pendingCreates = {
        ...s.pendingCreates,
        [dto.id]: {
          depositLamports: lamports.toString(),
          teamSize: input.teamSize,
          windowSecs: input.demoTiming?.depositSecs ?? input.depositWindowHours * 3600,
          durationSecs: input.demoTiming?.deadlineSecs ?? input.deadlineDays * 86_400,
          cleanupSecs: input.demoTiming?.cleanupSecs,
        },
      };
    });
    await refreshProject(dto.id);
    updateProject(dto.id, (p) => void (p.inviteCode = invite.code));
    await onchain.createOnChain(dto.id).catch(() => {}); // 실패는 알림으로 알렸다. S5에서 재시도
    return { ...findProject(dto.id)!, inviteUrl: inviteUrl(invite.code, origin) };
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
    if (isServiceSession()) return; // 서비스 모드에는 가상 동작이 없다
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
    if (isServiceSession()) persist(api.saveWorkingStyle(id, styleToDto(style)), "Working style");
  },

  // S5 → S7
  startAgreement(id: string) {
    if (isServiceSession()) return fire(onchain.lockMembers(id), "Start agreement");
    updateProject(id, (p) => {
      if (p.status === "recruiting" && p.members.length === p.teamSize && p.members.every((m) => m.paid)) {
        p.status = "agreement";
      }
    });
  },

  // S7
  saveTask(id: string, task: Task) {
    if (isServiceSession()) return fire(onchain.saveTask(id, task), "Save task");
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      const i = p.tasks.findIndex((t) => t.id === task.id);
      if (i >= 0) p.tasks[i] = task;
      else p.tasks.push(task);
    });
  },

  deleteTask(id: string, taskId: string) {
    if (isServiceSession()) return fire(onchain.deleteTask(id, taskId), "Remove task");
    updateProject(id, (p) => {
      if (p.status === "agreement") p.tasks = p.tasks.filter((t) => t.id !== taskId);
    });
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
    if (isServiceSession()) return fire(onchain.applyDraft(id), "Apply draft");
    updateProject(id, (p) => {
      if (p.status !== "agreement" || !p.draft) return;
      p.tasks = p.draft.tasks.map((t) => ({ ...t }));
      p.draft = null;
    });
  },

  // S7 → S10. 데모: 나와 마지막 팀원을 뺀 팀원은 바로 서명한 것으로 둔다
  sendForSignature(id: string) {
    if (isServiceSession()) return fire(onchain.propose(id));
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      p.status = "signing";
      const o = others(p);
      // 데모: 일부 팀원이 이미 서명한 것으로 둔다
      p.members.forEach((m) => (m.signed = m.wallet !== ME.wallet && o.length > 1 && m.wallet !== o[o.length - 1].wallet));
    });
  },

  // S10
  sign(id: string) {
    if (isServiceSession()) return fire(onchain.sign(id), "Sign agreement");
    const at = Date.now();
    updateProject(id, (p) => {
      const me = meIn(p);
      if (p.status !== "signing" || !me) return;
      me.signed = true;
      if (p.members.every((m) => m.signed)) activate(p, at);
    });
  },

  simulateSignatures(id: string) {
    if (isServiceSession()) return;
    const at = Date.now();
    updateProject(id, (p) => {
      if (p.status !== "signing" || !meIn(p)?.signed) return;
      p.members.forEach((m) => (m.signed = true));
      activate(p, at);
    });
  },

  requestChanges(id: string, note: string) {
    if (isServiceSession()) return fire(onchain.requestChanges(id, note), "Request changes");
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
    let started = false;
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (t && t.assignee === ME.wallet && t.status === "ready" && (p.status === "active" || p.status === "cleanup")) {
        t.status = "progress";
        started = true;
      }
    });
    // 서비스 모드: 팀원 화면에도 "진행 중"으로 보이도록 서버에 기록 (온체인 상태는 아님)
    if (started && isServiceSession()) fire(api.startTask(id, taskId), "Start task");
  },

  submitTask(id: string, taskId: string, submission: Omit<Submission, "at">) {
    if (isServiceSession()) return fire(onchain.submit(id, taskId, submission), "Submit task");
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
    if (isServiceSession()) return;
    const at = Date.now();
    updateProject(id, (p) => {
      const t = p.tasks.find((x) => x.id === taskId);
      if (t && t.assignee === ME.wallet && t.status === "review") simulateApprovals(p, t, at);
    });
  },

  // S13
  reviewTask(id: string, taskId: string, decision: "approved" | "rejected", reason: string) {
    if (isServiceSession()) return fire(onchain.review(id, taskId, decision, reason), "Review");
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
    if (isServiceSession()) return fire(onchain.simple(id, "End work period", (pda) => chain().endWorkPeriod(pda)));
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
    if (isServiceSession()) return fire(onchain.takeOver(id, taskId), "Take over");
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
    if (isServiceSession()) return fire(onchain.simple(id, "Settle project", (pda) => chain().settleProject(pda)));
    updateProject(id, (p) => {
      if (p.status === "cleanup") p.status = "settled";
    });
  },

  // S15
  claim(id: string) {
    if (isServiceSession()) return fire(onchain.simple(id, "Claim settlement", (pda) => chain().claimSettlement(pda)));
    updateProject(id, (p) => {
      const me = meIn(p);
      if (p.status === "settled" && me) me.claimed = true;
    });
  },
};

export const DEFAULT_DEPOSIT_UNITS = 10 * USDC;

/**
 * 상태를 바꾸는 버튼용 (await 가능). 서비스 모드는 트랜잭션·재조회가 끝난 뒤 성공 여부를 돌려주므로,
 * 화면은 성공했을 때만 다음 화면으로 이동한다 (지갑 승인 중에 다음 단계 화면이 "이용할 수 없음"으로 보이지 않게).
 * 데모·목업은 기존 actions를 그대로 부르고 바로 true.
 */
const demo = (f: () => void) => {
  f();
  return Promise.resolve(true);
};
export const perform = {
  startAgreement: (id: string) => (isServiceSession() ? once(`lock:${id}`, () => run(onchain.lockMembers(id), "Start agreement")) : demo(() => actions.startAgreement(id))),
  applyDraft: (id: string) => (isServiceSession() ? once(`draft:${id}`, () => run(onchain.applyDraft(id), "Apply draft")) : demo(() => actions.applyDraft(id))),
  sendForSignature: (id: string) => (isServiceSession() ? once(`propose:${id}`, () => run(onchain.propose(id), "Send for signature")) : demo(() => actions.sendForSignature(id))),
  sign: (id: string) => (isServiceSession() ? once(`sign:${id}`, () => run(onchain.sign(id), "Sign agreement")) : demo(() => actions.sign(id))),
  requestChanges: (id: string, note: string) => (isServiceSession() ? once(`changes:${id}`, () => run(onchain.requestChanges(id, note), "Request changes")) : demo(() => actions.requestChanges(id, note))),
  submitTask: (id: string, taskId: string, s: Omit<Submission, "at">, file?: File | null) =>
    isServiceSession() ? once(`submit:${taskId}`, () => run(onchain.submit(id, taskId, s, file), "Submit task")) : demo(() => actions.submitTask(id, taskId, s)),

  /** 첨부 파일 내려받기 주소 (서비스 모드, 서버에 저장된 경우만) */
  submissionFileUrl: (projectId: string, taskId: string, s: Submission | null): string | null =>
    isServiceSession() && s?.id && s.hasFile ? api.submissionFileUrl(projectId, taskId, s.id) : null,
  reviewTask: (id: string, taskId: string, decision: "approved" | "rejected", reason: string) =>
    isServiceSession() ? once(`review:${taskId}`, () => run(onchain.review(id, taskId, decision, reason), "Review")) : demo(() => actions.reviewTask(id, taskId, decision, reason)),
  endWorkPeriod: (id: string) => (isServiceSession() ? once(`end:${id}`, () => run(onchain.simple(id, "End work period", (pda) => chain().endWorkPeriod(pda)), "End work period")) : demo(() => actions.endWorkPeriod(id))),
  takeOver: (id: string, taskId: string) => (isServiceSession() ? once(`takeover:${taskId}`, () => run(onchain.takeOver(id, taskId), "Take over")) : demo(() => actions.takeOver(id, taskId))),
  finalizeSettlement: (id: string) => (isServiceSession() ? once(`settle:${id}`, () => run(onchain.simple(id, "Settle project", (pda) => chain().settleProject(pda)), "Settle project")) : demo(() => actions.finalizeSettlement(id))),
  claim: (id: string) => (isServiceSession() ? once(`claim:${id}`, () => run(onchain.simple(id, "Claim settlement", (pda) => chain().claimSettlement(pda)), "Claim settlement")) : demo(() => actions.claim(id))),

  /**
   * 실제 초대 링크. 서비스 모드에서 이 브라우저에 코드가 없으면 팀장은 서버에서 새로 발급받는다 (팀원은 null).
   * 데모는 예전 표시용 주소.
   */
  async inviteLink(id: string, origin: string): Promise<string | null> {
    const p = findProject(id);
    if (!p) return null;
    if (!isServiceSession()) return `https://nofreerider.zone/join/${p.inviteCode}`;
    if (p.inviteCode) return inviteUrl(p.inviteCode, origin);
    if (p.leader !== ME.wallet) return null;
    try {
      const inv = await api.createInvite(id, Math.min(5, Math.max(1, p.teamSize - 1)), 72);
      updateProject(id, (q) => void (q.inviteCode = inv.code));
      return inviteUrl(inv.code, origin);
    } catch (e) {
      notify(`Could not create an invite link: ${errorMessage(e)}`);
      return null;
    }
  },
};
