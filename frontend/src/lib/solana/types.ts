// ★ Shared file. Matches docs/INTERFACE.md v0.3. Changes follow the root CLAUDE.md §5 process.
// App-facing types (camelCase, lamports as bigint, base58 address strings, Unix-second numbers, hex hash strings).
// The raw Anchor-generated types are in ./idl/no_free_rider.ts; program.ts converts them to these.

/** INTERFACE.md "Constants" (anchor/.../constants.rs) */
export const NFR_LIMITS = {
  minMembers: 2,
  maxMembers: 6,
  maxTasks: 32,
  totalPoints: 100,
  minDepositLamports: 10_000_000n,
  /** Maximum cleanup period (seconds) */
  maxCleanupPeriodSecs: 30 * 24 * 60 * 60,
} as const;

/** 32-byte sha256 as 64 lowercase hex chars */
export type Hash32 = string;

/** Recruiting(S5) → Agreement(S7) → Signing(S10) → Active(S11) → Cleanup(S14) → Settled(S15) */
/** Cancelled: a deadline passed before start → depositors withdraw with withdraw_deposit */
export type ProjectStatus = "Recruiting" | "Agreement" | "Signing" | "Active" | "Cleanup" | "Settled" | "Cancelled";
/** Todo = the app's ready/progress */
export type TaskStatus = "Todo" | "InReview" | "Done";

export interface MemberInfo {
  wallet: string;
  deposited: bigint;
  /** Points originally assigned (fixed after the agreement) */
  points: number;
  taskCount: number;
  /** Points of the original tasks the member finished personally */
  donePoints: number;
  /** Amount received from approved tasks (including takeover rewards) */
  refunded: bigint;
  signed: boolean;
  claimed: boolean;
  /** Amount received as settlement */
  settlement: bigint;
}

export interface ProjectView {
  /** Project PDA address */
  address: string;
  leader: string;
  projectId: bigint;
  metaHash: Hash32;
  depositLamports: bigint;
  teamSize: number;
  status: ProjectStatus;
  createdAt: number;
  depositDeadline: number;
  deadline: number;
  /** Cleanup period length (seconds) */
  cleanupPeriod: number;
  /** 0 = cleanup has not started */
  cleanupEndsAt: number;
  /** Locked deposit pool (after lock_members) */
  pool: bigint;
  /** Total paid out of the vault (≤ pool) */
  paidOut: bigint;
  taskCount: number;
  liveTasks: number;
  totalPoints: number;
  agreementHash: Hash32;
  agreementVersion: number;
  settlementPool: bigint;
  recipients: number;
  settleAll: boolean;
  claimedRecipients: number;
  settlementPaid: bigint;
  /** [0] is the leader */
  members: MemberInfo[];
}

export interface TaskView {
  /** Task PDA address */
  address: string;
  project: string;
  index: number;
  assignee: string;
  /** Original assignee if taken over */
  originalAssignee: string | null;
  points: number;
  contentHash: Hash32;
  status: TaskStatus;
  /** All zeros = not submitted */
  submissionHash: Hash32;
  submittedAt: number;
  /** Bitmask (members index) of members who approved the current submission */
  approvals: number;
  rejectCount: number;
  /** Amount paid on approval */
  refunded: bigint;
  doneAt: number;
  payer: string;
}

/** INTERFACE.md "Errors". Program error names as-is (codes from 6000 in order) */
export type NfrErrorName =
  | "InvalidTeamSize"
  | "DepositTooSmall"
  | "InvalidDeadline"
  | "InvalidCleanupPeriod"
  | "InvalidStatus"
  | "InvalidTaskStatus"
  | "NotLeader"
  | "NotMember"
  | "AlreadyMember"
  | "ProjectFull"
  | "DepositWindowClosed"
  | "TeamNotFull"
  | "TooManyTasks"
  | "PointsOutOfRange"
  | "PointsTotalNot100"
  | "MemberWithoutTask"
  | "AgreementHashMismatch"
  | "AlreadySigned"
  | "NotAssignee"
  | "SelfReview"
  | "AlreadyVoted"
  | "OutsideWorkWindow"
  | "DeadlineNotReached"
  | "CleanupNotEnded"
  | "NotTakeable"
  | "AlreadyClaimed"
  | "NothingToClaim"
  | "PayoutExceedsPool"
  | "VaultBelowRent"
  | "AccountMismatch"
  | "MathOverflow"
  | "NotCancellable";

/** Client-only error codes (raised outside the program) */
/** TxFailed: execution failed (other than program errors) · TxTimeout: sent but not confirmed (has signature; check status instead of resending) */
export type ClientErrorName = "WalletNotConnected" | "UserRejected" | "NotFound" | "TxFailed" | "TxTimeout" | "Unknown";

export interface CreateProjectInput {
  /** id that links to the off-chain DB (the server picks it) */
  projectId: bigint;
  /** sha256 of the off-chain project info (name, description) */
  metaHash: Hash32;
  depositLamports: bigint;
  teamSize: number;
  /** Unix seconds */
  depositDeadline: number;
  deadline: number;
  cleanupPeriodSecs: number;
}

export interface TaskInput {
  assignee: string;
  points: number;
  /** sha256 of the off-chain task content (title, description, criteria, due date) — hash.ts taskContentHash */
  contentHash: Hash32;
}

/**
 * Chain access API. Implementation: program.ts (mock.ts is a placeholder; guest-mode screens use @/lib/app).
 * Throws `NfrzError` on failure (errors.ts). Write methods return the transaction signature.
 */
export interface NfrzApi {
  // ---------- Reads ----------
  getProject(address: string): Promise<ProjectView | null>;
  /** Projects I am a member of (newest first) */
  listMyProjects(wallet: string): Promise<ProjectView[]>;
  /** The project's tasks (index order, removed tasks excluded) */
  listTasks(projectAddress: string): Promise<TaskView[]>;

  // ---------- Recruiting (INTERFACE.md "Instructions") ----------
  /** Returns the new Project address */
  createProject(input: CreateProjectInput): Promise<{ address: string; signature: string }>;
  joinProject(projectAddress: string): Promise<string>;
  lockMembers(projectAddress: string): Promise<string>;

  // ---------- Agreement ----------
  /** Creates a task */
  /** Returns the new Task address and index (= task_count when sent) */
  createTask(projectAddress: string, input: TaskInput): Promise<{ address: string; signature: string; index: number }>;
  updateTask(taskAddress: string, input: TaskInput): Promise<string>;
  removeTask(taskAddress: string): Promise<string>;
  proposeAgreement(projectAddress: string, agreementHash: Hash32): Promise<string>;
  signAgreement(projectAddress: string, agreementHash: Hash32): Promise<string>;
  requestChanges(projectAddress: string): Promise<string>;

  // ---------- Work ----------
  submitTask(taskAddress: string, submissionHash: Hash32): Promise<string>;
  reviewTask(taskAddress: string, approve: boolean): Promise<string>;

  // ---------- Cleanup and settlement ----------
  endWorkPeriod(projectAddress: string): Promise<string>;
  takeOverTask(taskAddress: string): Promise<string>;
  settleProject(projectAddress: string): Promise<string>;
  claimSettlement(projectAddress: string): Promise<string>;

  // ---------- Cancel before start and return deposits ----------
  /** Anyone. Only before start and after a deadline condition passed */
  cancelProject(projectAddress: string): Promise<string>;
  /** Withdraw my deposit (once). With cancelFirst, cancel_project runs first in the same transaction */
  withdrawDeposit(projectAddress: string, cancelFirst?: boolean): Promise<string>;
}
