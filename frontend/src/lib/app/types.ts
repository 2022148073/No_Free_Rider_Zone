// Domain types used by the screens (S1–S16). Owner: C
// The model follows the design (points, majority review, takeover). Service mode maps it from the on-chain v0.3 accounts
// (docs/INTERFACE.md); amounts are micro-USDC in guest mode and lamports in service mode.

export const ROLES = ["Research", "Writing", "Slides/Design", "Presenting", "Coding", "Video", "Coordination"] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  wallet: string;
  name: string;
}

export interface WorkingStyle {
  good: Role[];
  avoid: Role[];
  /** Available hours per week (20 = 20 hours or more) */
  hours: number;
  /** YYYY-MM-DD, or "" if none */
  busyStart: string;
  busyEnd: string;
  notes: string;
}

export interface Member extends Person {
  paid: boolean;
  signed: boolean;
  /** Whether the settlement was claimed (S15) */
  claimed: boolean;
  workingStyle: WorkingStyle | null;
}

/** recruiting(S5) → agreement(S7~S9) → signing(S10) → active(S11~S13) → cleanup(S14) → settled(S15~S16) */
/** cancelled: cancelled before start in service mode (deposits returned) */
export type ProjectStatus = "recruiting" | "agreement" | "signing" | "active" | "cleanup" | "settled" | "cancelled";
export type TaskStatus = "ready" | "progress" | "review" | "done";

export interface Submission {
  /** Submission id stored on the server (service mode) */
  id?: string;
  /** Whether the attachment can be downloaded (service mode, stored on the server) */
  hasFile?: boolean;
  /** Indexes of the checked completion criteria */
  checked: number[];
  url: string;
  note: string;
  fileName: string | null;
  at: number;
}

export interface Review {
  reviewer: string;
  decision: "approved" | "rejected";
  reason: string;
  at: number;
}

export interface Task {
  id: string;
  title: string;
  description: string;
  criteria: string[];
  /** Current assignee wallet. null before assignment */
  assignee: string | null;
  /** Original assignee when the task was taken over (S14) */
  originalAssignee: string | null;
  points: number;
  /** YYYY-MM-DD */
  due: string;
  hours: number | null;
  /** Assignment reason from the AI draft */
  why: string | null;
  status: TaskStatus;
  submission: Submission | null;
  /** Reviews of the current submission. Cleared on rejection */
  reviews: Review[];
  /** Latest rejection reason */
  feedback: string | null;
  doneAt: number | null;
  /** Who approved it when it completed (for the S16 report) */
  approvedBy: string[];
  /** Service mode: the on-chain Task account. Missing for tasks not on-chain yet (drafts) */
  chain?: ChainTask;
}

/** On-chain Task account summary (JSON-safe: amounts are lamports as decimal strings, times are Unix seconds) */
export interface ChainTask {
  address: string;
  index: number;
  status: "Todo" | "InReview" | "Done";
  contentHash: string;
  submissionHash: string;
  submittedAt: number;
  approvals: number;
  rejectCount: number;
  refunded: string;
  payer: string;
}

export interface ChainMember {
  wallet: string;
  deposited: string;
  points: number;
  taskCount: number;
  donePoints: number;
  refunded: string;
  signed: boolean;
  claimed: boolean;
  settlement: string;
}

/** On-chain Project account summary (amounts are lamports as decimal strings, times are Unix seconds) */
export interface ChainProject {
  address: string;
  leader: string;
  projectId: string;
  metaHash: string;
  depositLamports: string;
  teamSize: number;
  status: ProjectStatus;
  deadline: number;
  cleanupPeriod: number;
  cleanupEndsAt: number;
  pool: string;
  paidOut: string;
  taskCount: number;
  liveTasks: number;
  totalPoints: number;
  agreementHash: string;
  agreementVersion: number;
  settlementPool: string;
  recipients: number;
  settleAll: boolean;
  claimedRecipients: number;
  settlementPaid: string;
  members: ChainMember[];
}

export interface ChangeRequest {
  author: string;
  note: string;
  at: number;
}

export type DraftApproach = "even" | "strengths";

export interface AiDraft {
  brief: string;
  count: number;
  approach: DraftApproach;
  tasks: Task[];
  regenerationsLeft: number;
  /** Draft id stored on the server (service mode) */
  serverId?: string | null;
  /** AI model that produced the draft. Missing for drafts built from local rules (guest mode) */
  model?: string | null;
  /** Whether a person has edited it */
  edited?: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  leader: string;
  /** Deposit per person. Integer micro-USDC (1 USDC = 1,000,000) in guest mode, lamports in service mode */
  depositUnits: number;
  teamSize: number;
  createdAt: number;
  /** Deposit deadline (ms) */
  depositDeadline: number;
  /** Work deadline (ms) */
  deadline: number;
  /** End of the cleanup period (ms). Set when cleanup starts */
  cleanupEndsAt: number | null;
  status: ProjectStatus;
  members: Member[];
  tasks: Task[];
  changeRequests: ChangeRequest[];
  inviteCode: string;
  draft: AiDraft | null;
  /** Service mode: Project PDA address (not the DB id) */
  pda?: string;
  /**
   * Service-mode on-chain state. undefined = not loaded yet, null = no on-chain account (before or after a failed create → unconfirmed).
   * When present, status, members, deposits, signatures, points, assignees, approvals, refunds and settlement all come from here.
   */
  chain?: ChainProject | null;
}

export interface Invitation {
  projectId: string;
  from: string;
  at: number;
}

export type ProjectFilter = "All" | "In progress" | "Recruiting" | "Done";

/** Display name per wallet (entered on first connect). Stored on the server in service mode, in this browser in guest mode */
export interface Profile {
  name: string;
}

export const DISPLAY_NAME_MAX = 20;

export interface DemoState {
  version: number;
  /** demo = guest mode with sample data · service = real wallet + server off-chain data + on-chain accounts */
  mode?: "demo" | "service";
  /** Current session wallet (a real wallet or the guest wallet = ME.wallet). null when signed out */
  wallet: string | null;
  /** Wallet address → display name. May be missing in older saved states */
  profiles?: Record<string, Profile>;
  /** Service mode: transactions that succeeded but are not confirmed on the server (/api/sync) yet. Only the confirmation is retried, never the transaction */
  pendingSyncs?: SyncJob[];
  /** Service mode: create_project arguments for projects not on-chain yet (or failed), for retries (lamports as decimal strings) */
  pendingCreates?: Record<string, PendingCreate>;
  projects: Project[];
  invitations: Invitation[];
  filter: ProjectFilter;
}

export interface SyncJob {
  kind: "project" | "task" | "task_update" | "agreement" | "submission" | "review";
  /** DB id (for agreements, the project id) */
  id: string;
  txSignature: string;
  taskIndex?: number;
  version?: number;
  /** remove_task confirmation (deletes the DB row) */
  removed?: boolean;
}

export interface PendingCreate {
  depositLamports: string;
  teamSize: number;
  /** Deposit window and work duration (seconds). Added to the current time when sending */
  windowSecs: number;
  durationSecs: number;
  /** Cleanup period (seconds). 2 days if missing */
  cleanupSecs?: number;
}
