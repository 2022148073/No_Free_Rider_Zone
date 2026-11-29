"use client";

// App state store. Owner: C
// - Module-level state + useSyncExternalStore. Server renders get null, so there is no hydration mismatch.
// - Persisted to localStorage so it survives reloads and navigation (falls back to memory on failure).
// - Guest mode uses sample data; teammates' actions (deposit, sign, review) are played by *simulate* actions.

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
/** Service mode is stored per wallet (on-chain snapshot + server data cache) */
const serviceKey = (wallet: string) => `nfrz-service-state:${wallet}`;
/** Last session (mode and wallet) */
const ACTIVE_KEY = "nfrz-active-session";
const DAY = 86_400_000;

/** Guest wallet address (Minji in the sample data) */
export const DEMO_WALLET = SEED_ME.wallet;

// ---------- Storage ----------

let state: DemoState | null = null;
const listeners = new Set<() => void>();

function readJson<T>(key: string): T | null {
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null; // storage unavailable
  }
}

function loadDemo(): DemoState {
  const parsed = readJson<DemoState>(STORAGE_KEY);
  if (parsed?.version === DEMO_VERSION && parsed.mode !== "service") return parsed;
  return seedState(Date.now());
}

/** Service-mode state: starts empty (no sample projects or sample ME) and is filled from the server */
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
  // Amount unit: service mode = lamports (SOL), guest mode = micro-USDC
  setAmountUnit(next.mode === "service" ? "SOL" : "USDC");
  try {
    const service = next.mode === "service" && next.wallet;
    window.localStorage.setItem(service ? serviceKey(next.wallet!) : STORAGE_KEY, JSON.stringify(next));
    window.localStorage.setItem(ACTIVE_KEY, JSON.stringify({ mode: service ? "service" : "demo", wallet: next.wallet }));
  } catch {
    // Ignore storage failures (the in-memory state is kept)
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

/** Current state (for tests and event handlers; renders use useDemo) */
export function getDemoState(): DemoState {
  return getSnapshot();
}

/** App state. null during server and first hydration renders */
export function useDemo(): DemoState | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

// ---------- Current time (for countdowns, refreshed every 30 s) ----------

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

// ---------- Toast ----------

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

// ---------- Session name ----------

/** Display name of the session user. Guest wallet = sample name (Minji); real wallet = the name entered on first connect */
export function sessionName(s: DemoState): string {
  if (!s.wallet || s.wallet === SEED_ME.wallet) return SEED_ME.name;
  return s.profiles?.[s.wallet]?.name ?? (s.mode === "service" ? "" : SEED_ME.name);
}

/** Connected with a real wallet but no display name yet */
export function needsDisplayName(s: DemoState): boolean {
  return !!s.wallet && s.wallet !== SEED_ME.wallet && !s.profiles?.[s.wallet];
}

/** Whether this is a service-mode session (real wallet + server) */
export function isServiceSession(s: DemoState | null = state): boolean {
  return !!s && s.mode === "service" && !!s.wallet;
}

/** Wallet of "me" in the data. Service mode = the connected wallet; guest mode = the sample ME */
function meWallet(s: DemoState | null = state): string {
  return s && isServiceSession(s) ? s.wallet! : SEED_ME.wallet;
}

/**
 * "Me" as used by the screens: the connected wallet and its display name in service mode, otherwise the sample Minji.
 * Values follow the store state (state changes re-render through the useDemo subscription).
 */
export const ME: Person = {
  get wallet() {
    return meWallet();
  },
  get name() {
    return state ? sessionName(state) || SEED_ME.name : SEED_ME.name;
  },
};

/** Renames "me" (the ME member) to the session name. In guest mode "me" is always the sample ME */
function applySessionName(s: DemoState) {
  const name = sessionName(s);
  const me = meWallet(s);
  if (name) for (const p of s.projects) for (const m of p.members) if (m.wallet === me) m.name = name;
}

/** Server save failures are only reported as a notification (the screen state is kept) */
function persist(promise: Promise<unknown>, what: string) {
  promise.catch((e: Error) => notify(`${what} was not saved to the server: ${e.message}`));
}

// ---------- Internal helpers ----------

function rid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Task id. Service mode uses a uuid for the server */
export function newTaskId() {
  return isServiceSession() ? crypto.randomUUID() : rid("t");
}

function meIn(p: Project): Member | undefined {
  return p.members.find((m) => m.wallet === meWallet());
}

function others(p: Project): Member[] {
  return p.members.filter((m) => m.wallet !== meWallet());
}

/** Guest-mode "free rider": the last member other than me. Does nothing in simulations */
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

/** Fills in approvals from teammates other than me and the assignee. Completes the task when the threshold is met */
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

/** All signed → work starts. Fills in teammates' progress for guest mode */
function activate(p: Project, at: number) {
  p.status = "active";
  for (const t of p.tasks) {
    Object.assign(t, { status: "ready", submission: null, reviews: [], feedback: null, doneAt: null, approvedBy: [] });
  }
  if (isServiceSession()) return; // service mode: never invent real teammates' progress
  const rider = freeRider(p);
  others(p).forEach((m, i) => {
    if (m.wallet === rider?.wallet) return;
    const ts = p.tasks.filter((t) => t.assignee === m.wallet);
    ts.forEach((t, j) => {
      if (i === 0 && j === 0) {
        // First teammate's first task: submitted + 1 approval → waits for my review (S13)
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

// ---------- Actions ----------

// ---------- Service mode: on-chain integration ----------
// Order: save off-chain content (server) → wallet transaction → server confirmation (/api/sync verifies on-chain) → re-read the chain.
// If server confirmation fails, the transaction is never resent (it goes to pendingSyncs and only the confirmation is retried).

/** Cleanup period (seconds). 2 days, same as guest mode */
const CLEANUP_SECS = 2 * 86_400;

let chainApi: NfrzApi | null = null;
/** AppShell (ServiceAuth) passes in the NfrzApi built with the connected wallet */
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

/** Reads the on-chain Project and Tasks. undefined if the RPC fails (keep the last known values) */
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

/** Re-reads one project from the server (off-chain) and the chain */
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

/** Server confirmation. On 409 (not on-chain yet) or network errors, queue and retry later; other rejections are dropped and reported */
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

/** Transaction + notifications (+ server confirmation). On TxTimeout, only the confirmation is retried later using the signature */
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

/** Errors already shown as a notification (never report the same error twice) */
const SHOWN = new WeakSet<object>();
function shown<E>(e: E): E {
  if (e && typeof e === "object") SHOWN.add(e);
  return e;
}

/**
 * For actions the screens do not await. Transaction errors were already reported by sendTx;
 * other errors (server save, validation, reads) are reported here — nothing fails silently.
 */
function fire(p: Promise<unknown>, label = "Action") {
  void run(p, label);
}

/** For screens that await: true on success; on failure reports the reason and returns false */
async function run(p: Promise<unknown>, label: string): Promise<boolean> {
  try {
    await p;
    return true;
  } catch (e) {
    if (!(e && typeof e === "object" && SHOWN.has(e))) notify(`${label} failed: ${errorMessage(e)}`);
    return false;
  }
}

/** Actions in progress (so pressing the same button again does not send a second transaction) */
const inFlight = new Set<string>();
function once(key: string, start: () => Promise<boolean>): Promise<boolean> {
  if (inFlight.has(key)) {
    notify("Still waiting for the previous request — check your wallet.");
    return Promise.resolve(false);
  }
  inFlight.add(key);
  return start().finally(() => inFlight.delete(key));
}

/** Puts one task saved from the AI draft or the editor on-chain (create or update) */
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
  // Show it immediately (before it is on-chain, assignee and points are this browser's input)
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

/** Service-mode actions. Every state-changing button sends a real transaction and re-reads the chain afterwards */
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

  /** Apply draft: remove the existing tasks and create the draft tasks on-chain one by one (one wallet approval per task) */
  async applyDraft(id: string) {
    const p = findProject(id);
    const draft = p?.draft;
    if (!p || !draft || p.status !== "agreement" || !p.chain) return;
    // On-chain task_count never decreases → check the cumulative limit before removing existing tasks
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

  /** Propose: the server computes and records the hash from on-chain tasks; the client recomputes it and proposes only if they match */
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

  /** Sign: recompute the hash from on-chain tasks and sign only if it matches both the on-chain and server agreement */
  async sign(id: string) {
    const pda = onChainPda(findProject(id));
    try {
      const [view, tasks] = await loadChain(pda);
      if (!view) throw new NfrzError("NotFound", "Could not read the project on-chain.");
      const hash = await agreementHashFromChain(view, tasks);
      // Sign only if the on-chain hash equals the hash recomputed from on-chain tasks. The server record is compared when it can be read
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
      // Upload the attachment before the transaction (if it fails, the submit transaction is not sent)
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
      // Save the reason on the server first (when there is a submission record); the vote itself is the on-chain review_task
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

  /** Cancel before start and withdraw the deposit. If not cancelled yet, cancel_project → withdraw_deposit in one transaction */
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
  /** Service mode: deposit per person (lamports). Used instead of depositUnits when set */
  depositLamports?: bigint;
  /** Service mode custom timing (seconds). Used instead of days/hours when set (real on-chain time checks still apply) */
  demoTiming?: { depositSecs: number; deadlineSecs: number; cleanupSecs: number };
}

export const actions = {
  /**
   * Starts a session. address = a real wallet address (connected on S1), or omitted for the guest wallet.
   * In guest mode, "me" in the data is always the sample Minji (ME), regardless of the wallet.
   */
  connect(address: string = SEED_ME.wallet) {
    const cur = getSnapshot();
    // Service mode: switch to the state stored for this real wallet (no sample data)
    if (SERVICE_ENABLED && address !== SEED_ME.wallet) {
      if (cur.mode !== "service" || cur.wallet !== address) commit(loadService(address));
      return;
    }
    // Guest mode: reload the guest state when coming from service mode
    const next = cur.mode === "service" ? loadDemo() : structuredClone(cur);
    next.wallet = address;
    applySessionName(next);
    commit(next);
  },

  /** Saves the wallet's display name (on first connect). Applied to "me" immediately if it is the session wallet */
  setDisplayName(address: string, name: string) {
    update((s) => {
      s.profiles = { ...s.profiles, [address]: { name: name.trim() } };
      applySessionName(s);
    });
  },

  /** Service mode saves to the server (DB) first and applies on success. Throws on failure */
  async saveDisplayName(address: string, name: string) {
    if (isServiceSession() && getSnapshot().wallet === address) {
      try {
        await api.saveProfile(name.trim());
      } catch (e) {
        // If the server (DB or session key) is not configured, save in this browser only and notify. Other errors are shown on screen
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
   * Service mode: loads the server's off-chain data (projects I am a member of) and merges it
   * with the on-chain accounts read through the chain API.
   */
  async syncFromServer(profileName?: string | null) {
    if (!isServiceSession()) return;
    const wallet = getSnapshot().wallet!;
    const list = await api.listProjects();
    const details: ProjectDetailDto[] = await Promise.all(list.map((p) => api.project(p.id)));
    const chains = await Promise.all(details.map((d) => loadChain(d.projectPda)));
    if (getSnapshot().wallet !== wallet) return; // the wallet changed meanwhile
    update((s) => {
      if (profileName) s.profiles = { ...s.profiles, [wallet]: { name: profileName } };
      const ids = new Set(details.map((d) => d.id));
      // Drop local projects the server no longer returns (access lost or deleted)
      s.projects = s.projects.filter((p) => ids.has(p.id));
      details.forEach((d, i) => upsert(s, d, chains[i][0], chains[i][1]));
      applySessionName(s);
    });
  },

  /** Service-mode polling: picks up deposits, signatures, submissions and approvals made in other browsers, and retries pending confirmations */
  async poll() {
    if (!isServiceSession()) return;
    for (const job of getSnapshot().pendingSyncs ?? []) await syncTx(job);
    await actions.syncFromServer();
  },

  /** S5 (service mode): create a project on-chain again when the first attempt failed (leader) */
  retryCreateOnChain(id: string) {
    fire(onchain.createOnChain(id), "Create project");
  },

  /** S5·S7·S10 (service mode): cancel a project whose pre-start deadline passed + withdraw my deposit */
  cancelAndWithdraw(id: string) {
    fire(onchain.cancelAndWithdraw(id), "Cancel & withdraw");
  },

  /** S5 (service mode): deposit and join as an on-chain member */
  deposit(id: string) {
    fire(onchain.deposit(id), "Deposit");
  },

  /** Service mode: accept an invite link → fetch the project's off-chain data. Returns the project id */
  async acceptInvite(code: string): Promise<string> {
    const { projectId } = await api.acceptInvite(code);
    await refreshProject(projectId);
    return projectId;
  },

  /** Resets the guest data to its initial state (stays connected) */
  reset() {
    if (isServiceSession()) return; // service mode has no sample data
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
   * S3 (service mode): creates the project on the server (name, description, project_id, PDA, meta_hash) and an invite link,
   * then sends create_project (with the deposit) from the wallet. If the transaction fails, the project stays "not on-chain" and S5 can retry.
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
    await onchain.createOnChain(dto.id).catch(() => {}); // failure was already reported; retry from S5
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

  // S5 guest mode: fill the open seats with teammates and mark everyone as paid
  simulateDeposits(id: string) {
    if (isServiceSession()) return; // service mode has no simulated actions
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
   * S8 → S9. Guest mode uses local rules (generateDraft); service mode calls the server's AI API.
   * Throws if the AI fails — never replaced with a local template result.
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

  /** S9 regenerate (uses one of the remaining attempts). Service mode calls the AI again */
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

  /** Applies the draft to the agreement editor (S7). It does not replace on-chain registration or the team's agreement */
  applyDraft(id: string) {
    if (isServiceSession()) return fire(onchain.applyDraft(id), "Apply draft");
    updateProject(id, (p) => {
      if (p.status !== "agreement" || !p.draft) return;
      p.tasks = p.draft.tasks.map((t) => ({ ...t }));
      p.draft = null;
    });
  },

  // S7 → S10. Guest mode: teammates other than me and the last one are marked as already signed
  sendForSignature(id: string) {
    if (isServiceSession()) return fire(onchain.propose(id));
    updateProject(id, (p) => {
      if (p.status !== "agreement") return;
      p.status = "signing";
      const o = others(p);
      // Guest mode: some teammates have already signed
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
    // Service mode: record it on the server so teammates also see it "in progress" (not an on-chain state)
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

  /** Guest mode: teammates approve my submission */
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

  // S11 → S14. Guest mode: teammates other than the free rider finish their remaining work before the deadline
  endWorkPeriod(id: string) {
    if (isServiceSession()) return fire(onchain.simple(id, "End work period", (pda) => chain().endWorkPeriod(pda)));
    const at = Date.now();
    updateProject(id, (p) => {
      if (p.status !== "active") return;
      const rider = freeRider(p);
      // Service mode never invents teammates' remaining work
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
 * For state-changing buttons (awaitable). In service mode it resolves after the transaction and re-read finish,
 * so screens navigate only on success (the next screen never shows "not available" behind the wallet prompt).
 * Guest mode calls the existing actions and resolves true immediately.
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

  /** Attachment download URL (service mode, only when the file is stored on the server) */
  submissionFileUrl: (projectId: string, taskId: string, s: Submission | null): string | null =>
    isServiceSession() && s?.id && s.hasFile ? api.submissionFileUrl(projectId, taskId, s.id) : null,
  reviewTask: (id: string, taskId: string, decision: "approved" | "rejected", reason: string) =>
    isServiceSession() ? once(`review:${taskId}`, () => run(onchain.review(id, taskId, decision, reason), "Review")) : demo(() => actions.reviewTask(id, taskId, decision, reason)),
  endWorkPeriod: (id: string) => (isServiceSession() ? once(`end:${id}`, () => run(onchain.simple(id, "End work period", (pda) => chain().endWorkPeriod(pda)), "End work period")) : demo(() => actions.endWorkPeriod(id))),
  takeOver: (id: string, taskId: string) => (isServiceSession() ? once(`takeover:${taskId}`, () => run(onchain.takeOver(id, taskId), "Take over")) : demo(() => actions.takeOver(id, taskId))),
  finalizeSettlement: (id: string) => (isServiceSession() ? once(`settle:${id}`, () => run(onchain.simple(id, "Settle project", (pda) => chain().settleProject(pda)), "Settle project")) : demo(() => actions.finalizeSettlement(id))),
  claim: (id: string) => (isServiceSession() ? once(`claim:${id}`, () => run(onchain.simple(id, "Claim settlement", (pda) => chain().claimSettlement(pda)), "Claim settlement")) : demo(() => actions.claim(id))),

  /**
   * Real invite link. In service mode, if this browser has no code, the leader gets a new one from the server (members get null).
   * Guest mode returns the display-only address.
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
