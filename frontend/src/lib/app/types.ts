// 화면(S1~S16) 목업이 쓰는 도메인 타입. 소유자: C
// 주의: 디자인(포인트·다수결 검토·인수인계·USDC)을 따른 모델이라 docs/INTERFACE.md v0.1(SOL·팀장 검토·균등 개수)과 다르다.
// 실제 체인 연결 전에 이 모델로 INTERFACE.md를 갱신할지 팀이 결정해야 한다 (루트 CLAUDE.md §5).

export const ROLES = ["Research", "Writing", "Slides/Design", "Presenting", "Coding", "Video", "Coordination"] as const;
export type Role = (typeof ROLES)[number];

export interface Person {
  wallet: string;
  name: string;
}

export interface WorkingStyle {
  good: Role[];
  avoid: Role[];
  /** 주당 가능 시간 (20 = 20시간 이상) */
  hours: number;
  /** YYYY-MM-DD, 없으면 "" */
  busyStart: string;
  busyEnd: string;
  notes: string;
}

export interface Member extends Person {
  paid: boolean;
  signed: boolean;
  /** 정산금 수령 여부 (S15) */
  claimed: boolean;
  workingStyle: WorkingStyle | null;
}

/** recruiting(S5) → agreement(S7~S9) → signing(S10) → active(S11~S13) → cleanup(S14) → settled(S15~S16) */
/** cancelled: 서비스 모드에서 시작 전 취소됨 (보증금 반환) */
export type ProjectStatus = "recruiting" | "agreement" | "signing" | "active" | "cleanup" | "settled" | "cancelled";
export type TaskStatus = "ready" | "progress" | "review" | "done";

export interface Submission {
  /** 서버에 저장된 제출 id (서비스 모드) */
  id?: string;
  /** 첨부 파일을 내려받을 수 있는지 (서비스 모드, 서버에 저장됨) */
  hasFile?: boolean;
  /** 체크한 완료 기준 index */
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
  /** 현재 담당자 wallet. 배분 전에는 null */
  assignee: string | null;
  /** 인수인계(S14)된 경우 원래 담당자 */
  originalAssignee: string | null;
  points: number;
  /** YYYY-MM-DD */
  due: string;
  hours: number | null;
  /** AI 초안의 배정 이유 */
  why: string | null;
  status: TaskStatus;
  submission: Submission | null;
  /** 현재 제출에 대한 검토. 반려되면 비운다 */
  reviews: Review[];
  /** 마지막 반려 사유 */
  feedback: string | null;
  doneAt: number | null;
  /** 완료 시 승인한 사람들 (S16 기록용) */
  approvedBy: string[];
  /** 서비스 모드: 온체인 Task 계정. 없으면 아직 온체인에 없는 태스크(초안) */
  chain?: ChainTask;
}

/** 온체인 Task 계정 요약 (JSON 저장용: 금액은 lamports 10진 문자열, 시각은 Unix 초) */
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

/** 온체인 Project 계정 요약 (금액은 lamports 10진 문자열, 시각은 Unix 초) */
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
  /** 서버에 저장된 초안 id (서비스 모드) */
  serverId?: string | null;
  /** 초안을 만든 AI 모델. 없으면 로컬 규칙(데모)으로 만든 초안 */
  model?: string | null;
  /** 사람이 고친 적이 있는지 */
  edited?: boolean;
}

export interface Project {
  id: string;
  name: string;
  description: string;
  leader: string;
  /** 1인 보증금. micro-USDC 정수 (1 USDC = 1,000,000) */
  depositUnits: number;
  teamSize: number;
  createdAt: number;
  /** 입금 마감 (ms) */
  depositDeadline: number;
  /** 작업 마감 (ms) */
  deadline: number;
  /** 정리 기간 종료 (ms). cleanup 진입 시 설정 */
  cleanupEndsAt: number | null;
  status: ProjectStatus;
  members: Member[];
  tasks: Task[];
  changeRequests: ChangeRequest[];
  inviteCode: string;
  draft: AiDraft | null;
  /** 서비스 모드: Project PDA 주소 (DB id와 다르다) */
  pda?: string;
  /**
   * 서비스 모드 온체인 상태. undefined = 아직 조회 전(로딩), null = 온체인 계정 없음(생성 트랜잭션 전·실패 → 미확정).
   * 있으면 상태·멤버·입금·서명·포인트·담당자·승인·환급·정산은 모두 여기서 온다.
   */
  chain?: ChainProject | null;
}

export interface Invitation {
  projectId: string;
  from: string;
  at: number;
}

export type ProjectFilter = "All" | "In progress" | "Recruiting" | "Done";

/** 지갑별 표시 이름 (처음 연결할 때 입력). 목업 단계에서는 이 브라우저에만 저장된다 */
export interface Profile {
  name: string;
}

export const DISPLAY_NAME_MAX = 20;

export interface DemoState {
  version: number;
  /** demo = 시드 목업 데이터 · service = 실제 지갑 + 서버 오프체인 데이터 (온체인 값은 연동 전까지 이 브라우저의 임시 값) */
  mode?: "demo" | "service";
  /** 현재 세션 지갑 주소 (실제 지갑 또는 데모 지갑 = ME.wallet). 없으면 미로그인 */
  wallet: string | null;
  /** 지갑 주소 → 표시 이름. 예전 저장본에는 없을 수 있다 */
  profiles?: Record<string, Profile>;
  /** 서비스 모드: 트랜잭션은 성공했지만 서버 확정(/api/sync)이 아직인 작업. 트랜잭션을 다시 보내지 않고 확정만 재시도한다 */
  pendingSyncs?: SyncJob[];
  /** 서비스 모드: 온체인 생성 전(또는 실패한) 프로젝트의 create_project 인자. 재시도용 (lamports는 10진 문자열) */
  pendingCreates?: Record<string, PendingCreate>;
  projects: Project[];
  invitations: Invitation[];
  filter: ProjectFilter;
}

export interface SyncJob {
  kind: "project" | "task" | "task_update" | "agreement" | "submission" | "review";
  /** DB id (agreement는 프로젝트 id) */
  id: string;
  txSignature: string;
  taskIndex?: number;
  version?: number;
  /** remove_task 확정 (DB 행 삭제) */
  removed?: boolean;
}

export interface PendingCreate {
  depositLamports: string;
  teamSize: number;
  /** 입금 기간·작업 기간 (초). 보낼 때 현재 시각에 더한다 */
  windowSecs: number;
  durationSecs: number;
  /** 정리 기간 (초). 없으면 2일 */
  cleanupSecs?: number;
}
