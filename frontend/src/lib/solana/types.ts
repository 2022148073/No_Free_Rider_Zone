// ★ 공유 파일. docs/INTERFACE.md v0.2와 1:1. 변경은 루트 CLAUDE.md §5 절차.
// 앱에서 쓰는 형태로 정리한 타입이다 (camelCase, 금액 lamports bigint, 주소 base58 문자열, 시각 Unix 초 number, 해시 hex 문자열).
// Anchor가 생성한 원본 타입은 ./idl/no_free_rider.ts, program.ts가 이 타입으로 변환한다.

/** INTERFACE.md "상수" (anchor/.../constants.rs) */
export const NFR_LIMITS = {
  minMembers: 2,
  maxMembers: 6,
  maxTasks: 32,
  totalPoints: 100,
  minDepositLamports: 10_000_000n,
  /** 정리 기간 상한 (초) */
  maxCleanupPeriodSecs: 30 * 24 * 60 * 60,
} as const;

/** 32바이트 sha256을 소문자 hex 64자로 */
export type Hash32 = string;

/** Recruiting(S5) → Agreement(S7) → Signing(S10) → Active(S11) → Cleanup(S14) → Settled(S15) */
/** Cancelled: 시작 전 마감 조건이 지나 취소됨 → 예치자가 withdraw_deposit으로 반환 */
export type ProjectStatus = "Recruiting" | "Agreement" | "Signing" | "Active" | "Cleanup" | "Settled" | "Cancelled";
/** Todo = 프런트의 ready/progress */
export type TaskStatus = "Todo" | "InReview" | "Done";

export interface MemberInfo {
  wallet: string;
  deposited: bigint;
  /** 원래 배정받은 포인트 (합의 후 고정) */
  points: number;
  taskCount: number;
  /** 원래 태스크 중 본인이 끝낸 포인트 */
  donePoints: number;
  /** 승인된 태스크로 받은 금액 (인수 보상 포함) */
  refunded: bigint;
  signed: boolean;
  claimed: boolean;
  /** 정산금으로 받은 금액 */
  settlement: bigint;
}

export interface ProjectView {
  /** Project PDA 주소 */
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
  /** 정리 기간 길이 (초) */
  cleanupPeriod: number;
  /** 0 = 아직 정리 기간 아님 */
  cleanupEndsAt: number;
  /** 확정된 보증금 풀 (lock_members 이후) */
  pool: bigint;
  /** 금고에서 나간 누적 금액 (≤ pool) */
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
  /** [0]은 팀장 */
  members: MemberInfo[];
}

export interface TaskView {
  /** Task PDA 주소 */
  address: string;
  project: string;
  index: number;
  assignee: string;
  /** 인수된 경우 원래 담당자 */
  originalAssignee: string | null;
  points: number;
  contentHash: Hash32;
  status: TaskStatus;
  /** 0으로 채워져 있으면 미제출 */
  submissionHash: Hash32;
  submittedAt: number;
  /** 현재 제출에 승인한 멤버들의 members index 비트마스크 */
  approvals: number;
  rejectCount: number;
  /** 승인 시 지급된 금액 */
  refunded: bigint;
  doneAt: number;
  payer: string;
}

/** INTERFACE.md "에러". 프로그램 에러 이름 그대로 (코드 6000부터 순서대로) */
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

/** 프런트 전용 에러 코드 (프로그램 밖에서 발생) */
/** TxFailed: 실행 실패(프로그램 오류 외) · TxTimeout: 보냈지만 확인되지 않음(signature 있음, 다시 보내지 말고 상태를 확인) */
export type ClientErrorName = "WalletNotConnected" | "UserRejected" | "NotFound" | "TxFailed" | "TxTimeout" | "Unknown";

export interface CreateProjectInput {
  /** 오프체인 DB와 연결하는 id (프런트는 Date.now() 등) */
  projectId: bigint;
  /** 오프체인 프로젝트 정보(이름·설명)의 sha256 */
  metaHash: Hash32;
  depositLamports: bigint;
  teamSize: number;
  /** Unix 초 */
  depositDeadline: number;
  deadline: number;
  cleanupPeriodSecs: number;
}

export interface TaskInput {
  assignee: string;
  points: number;
  /** 오프체인 태스크 내용(제목·설명·완료 기준·마감일)의 sha256 — hash.ts taskContentHash */
  contentHash: Hash32;
}

/**
 * 체인 접근 API. 구현: program.ts (실제), mock.ts (미구현 — 화면 목업은 @/lib/app).
 * 실패 시 `NfrzError`를 던진다 (errors.ts). change 메서드는 트랜잭션 서명(signature)을 반환한다.
 */
export interface NfrzApi {
  // ---------- 조회 ----------
  getProject(address: string): Promise<ProjectView | null>;
  /** 내가 멤버인 프로젝트 (최신순) */
  listMyProjects(wallet: string): Promise<ProjectView[]>;
  /** 프로젝트의 태스크 (index 순, 삭제된 태스크 제외) */
  listTasks(projectAddress: string): Promise<TaskView[]>;

  // ---------- 모집 (INTERFACE.md "Instructions") ----------
  /** 반환: 새 Project 주소 */
  createProject(input: CreateProjectInput): Promise<{ address: string; signature: string }>;
  joinProject(projectAddress: string): Promise<string>;
  lockMembers(projectAddress: string): Promise<string>;

  // ---------- 합의서 ----------
  /** 반환: 새 Task 주소 */
  /** 반환: 새 Task 주소와 index (= 보낼 때의 task_count) */
  createTask(projectAddress: string, input: TaskInput): Promise<{ address: string; signature: string; index: number }>;
  updateTask(taskAddress: string, input: TaskInput): Promise<string>;
  removeTask(taskAddress: string): Promise<string>;
  proposeAgreement(projectAddress: string, agreementHash: Hash32): Promise<string>;
  signAgreement(projectAddress: string, agreementHash: Hash32): Promise<string>;
  requestChanges(projectAddress: string): Promise<string>;

  // ---------- 진행 ----------
  submitTask(taskAddress: string, submissionHash: Hash32): Promise<string>;
  reviewTask(taskAddress: string, approve: boolean): Promise<string>;

  // ---------- 정리·정산 ----------
  endWorkPeriod(projectAddress: string): Promise<string>;
  takeOverTask(taskAddress: string): Promise<string>;
  settleProject(projectAddress: string): Promise<string>;
  claimSettlement(projectAddress: string): Promise<string>;

  // ---------- 시작 전 취소·보증금 반환 ----------
  /** 누구나. 시작 전이고 마감 조건이 지났을 때만 */
  cancelProject(projectAddress: string): Promise<string>;
  /** 본인 보증금 반환 (1회). cancelFirst면 같은 트랜잭션에서 먼저 cancel_project */
  withdrawDeposit(projectAddress: string, cancelFirst?: boolean): Promise<string>;
}
