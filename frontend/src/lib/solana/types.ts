// ★ 공유 파일. docs/INTERFACE.md와 1:1. 변경은 루트 CLAUDE.md §5 절차.
// 앱에서 쓰는 형태로 정리한 타입이다 (camelCase, 금액 bigint, 주소 base58 문자열, 시각 Unix 초 number).
// Anchor가 생성한 원본 타입은 ./idl/에 있고, program.ts가 이 타입으로 변환한다.

/** INTERFACE.md "상수" */
export const NFR_LIMITS = {
  maxMembers: 8,
  minMembers: 2,
  maxTasks: 64,
  minDepositLamports: 10_000_000n,
  /** 바이트 기준 */
  nameMaxLen: 64,
  titleMaxLen: 96,
  uriMaxLen: 200,
} as const;

export type ProjectStatus = "Recruiting" | "Planning" | "Active" | "Settled";
export type TaskStatus = "Todo" | "InReview" | "Approved";

export interface MemberInfo {
  wallet: string;
  deposited: bigint;
  /** 태스크 승인으로 돌려받은 누적액 */
  refunded: bigint;
  taskCount: number;
  approvedCount: number;
  /** claim_settlement 완료 여부 */
  settled: boolean;
}

export interface ProjectView {
  /** Project PDA 주소. 라우트 /projects/[address]의 키 */
  address: string;
  leader: string;
  projectId: bigint;
  name: string;
  /** 1인 보증금 */
  depositLamports: bigint;
  /** Unix 초 */
  deadline: number;
  status: ProjectStatus;
  taskCount: number;
  completedMembers: number;
  settlementPool: bigint;
  claimedCompleters: number;
  /** [0]은 팀장 */
  members: MemberInfo[];
  createdAt: number;
}

export interface TaskView {
  /** Task PDA 주소 */
  address: string;
  project: string;
  index: number;
  assignee: string;
  title: string;
  /** 제출 전 "" */
  submissionUri: string;
  status: TaskStatus;
  rejectCount: number;
  /** 0 = 미제출 */
  submittedAt: number;
  /** 0 = 미검토 */
  reviewedAt: number;
  refunded: bigint;
}

/** INTERFACE.md "에러". 프로그램 에러 이름 그대로 */
export type NfrErrorName =
  | "NameTooLong"
  | "TitleTooLong"
  | "UriTooLong"
  | "EmptyString"
  | "DepositTooSmall"
  | "DeadlineInPast"
  | "InvalidStatus"
  | "InvalidTaskStatus"
  | "NotLeader"
  | "NotMember"
  | "AlreadyMember"
  | "ProjectFull"
  | "NotEnoughMembers"
  | "TooManyTasks"
  | "UnequalTaskCounts"
  | "NotAssignee"
  | "InvalidReviewer"
  | "DeadlinePassed"
  | "DeadlineNotReached"
  | "AlreadyClaimed"
  | "NothingToClaim"
  | "MathOverflow";

/** 프런트 전용 에러 코드 (프로그램 밖에서 발생) */
export type ClientErrorName = "WalletNotConnected" | "UserRejected" | "NotFound" | "Unknown";

export interface CreateProjectInput {
  name: string;
  depositLamports: bigint;
  /** Unix 초 */
  deadline: number;
}

/**
 * 체인 접근 API. 페이지는 `useNfrz().api`로만 체인을 다룬다.
 * 구현: program.ts (실제), mock.ts (목업). 실패 시 `NfrzError`를 던진다 (errors.ts).
 * change 메서드는 트랜잭션 서명(signature)을 반환한다.
 */
export interface NfrzApi {
  // ---------- 조회 ----------
  getProject(address: string): Promise<ProjectView | null>;
  /** 내가 멤버인 프로젝트 (최신순) */
  listMyProjects(wallet: string): Promise<ProjectView[]>;
  /** 프로젝트의 태스크 (index 순) */
  listTasks(projectAddress: string): Promise<TaskView[]>;

  // ---------- 변경 (INTERFACE.md "Instructions") ----------
  /** 반환: 새 Project 주소 */
  createProject(input: CreateProjectInput): Promise<{ address: string; signature: string }>;
  joinProject(projectAddress: string): Promise<string>;
  lockMembers(projectAddress: string): Promise<string>;
  createTask(projectAddress: string, assignee: string, title: string): Promise<string>;
  startProject(projectAddress: string): Promise<string>;
  submitTask(taskAddress: string, submissionUri: string): Promise<string>;
  reviewTask(taskAddress: string, approve: boolean): Promise<string>;
  settleProject(projectAddress: string): Promise<string>;
  claimSettlement(projectAddress: string): Promise<string>;
}
