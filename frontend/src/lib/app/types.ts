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
export type ProjectStatus = "recruiting" | "agreement" | "signing" | "active" | "cleanup" | "settled";
export type TaskStatus = "ready" | "progress" | "review" | "done";

export interface Submission {
  /** 서버에 저장된 제출 id (서비스 모드) */
  id?: string;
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
  projects: Project[];
  invitations: Invitation[];
  filter: ProjectFilter;
}
