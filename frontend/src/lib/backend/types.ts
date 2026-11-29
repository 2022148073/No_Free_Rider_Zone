// 서버 API(src/app/api/**)와 클라이언트가 주고받는 오프체인 데이터 형식. 소유자: C
// 온체인이 원본인 값(보증금·상태·포인트·담당자·서명·승인·환급·정산)은 여기에 없다.
// 예외: DraftTaskDto.assignee/points(AI 초안 제안), AgreementDto.content(합의서 해시 원문 스냅샷).

import type { Hash32 } from "@/lib/solana/types";

/** draft: DB에만 있음 · pending: 트랜잭션 보냄 · confirmed: 온체인 해시 확인 · failed: 실패(재시도 가능) */
export type SyncStatus = "draft" | "pending" | "confirmed" | "failed";

export interface SyncDto {
  status: SyncStatus;
  txSignature: string | null;
}

export interface ProfileDto {
  wallet: string;
  displayName: string;
}

export interface SessionDto {
  wallet: string;
  /** 세션 만료 (Unix 초) */
  exp: number;
  profile: ProfileDto | null;
}

export interface MemberDto {
  wallet: string;
  displayName: string;
  role: "leader" | "member";
  joinedAt: string;
}

export interface WorkingStyleDto {
  good: string[];
  avoid: string[];
  hours: number;
  busyStart: string;
  busyEnd: string;
  notes: string;
}

export interface TaskContentInput {
  title: string;
  description: string;
  criteria: string[];
  /** YYYY-MM-DD */
  due: string;
}

export interface TaskContentDto extends TaskContentInput {
  id: string;
  taskIndex: number | null;
  taskPda: string | null;
  hours: number | null;
  why: string | null;
  contentHash: Hash32;
  sync: SyncDto;
  /** 담당자가 "Start task"를 누른 시각 (진행 중 표시, 온체인 상태 아님) */
  startedAt: string | null;
  /** 확정 후 update_task로 올릴 수정안 */
  pending: { content: TaskContentInput; hash: Hash32; txSignature: string | null } | null;
}

export interface DraftTaskDto extends TaskContentInput {
  id: string;
  hours: number | null;
  why: string | null;
  /** 제안된 담당자 지갑 (초안) */
  assignee: string | null;
  /** 제안된 포인트 (초안) */
  points: number;
}

export interface DraftDto {
  id: string;
  brief: string;
  count: number;
  approach: "even" | "strengths";
  tasks: DraftTaskDto[];
  /** AI 모델 id. null이면 AI가 만든 것이 아님 */
  model: string | null;
  edited: boolean;
  regenerationsLeft: number;
  status: "draft" | "applied" | "discarded";
  createdAt: string;
}

export interface AgreementDto {
  version: number;
  content: Record<string, unknown>;
  agreementHash: Hash32;
  sync: SyncDto;
  createdBy: string;
  createdAt: string;
}

export interface ChangeRequestDto {
  id: string;
  author: string;
  note: string;
  agreementVersion: number | null;
  createdAt: string;
}

export interface ReviewDto {
  id: string;
  reviewer: string;
  decision: "approved" | "rejected";
  reason: string;
  sync: SyncDto;
  createdAt: string;
}

export interface SubmissionDto {
  id: string;
  taskId: string;
  submitter: string;
  url: string;
  note: string;
  fileName: string | null;
  checked: number[];
  submissionHash: Hash32;
  sync: SyncDto;
  createdAt: string;
  /** 첨부 파일이 서버에 저장돼 있어 내려받을 수 있는지 */
  hasFile: boolean;
  reviews: ReviewDto[];
}

export interface ProjectDto {
  id: string;
  name: string;
  description: string;
  leader: string;
  /** create_project의 project_id (u64, 10진 문자열) */
  onchainProjectId: string;
  projectPda: string;
  metaHash: Hash32;
  sync: SyncDto;
  members: MemberDto[];
  myRole: "leader" | "member";
  createdAt: string;
}

export interface ProjectDetailDto extends ProjectDto {
  workingStyles: Record<string, WorkingStyleDto>;
  tasks: TaskContentDto[];
  draft: DraftDto | null;
  agreement: AgreementDto | null;
  changeRequests: ChangeRequestDto[];
  submissions: SubmissionDto[];
}

export interface InviteDto {
  code: string;
  expiresAt: string;
  maxUses: number;
  uses: number;
}

export interface InvitePreviewDto {
  code: string;
  projectId: string;
  projectName: string;
  description: string;
  leaderName: string;
  memberCount: number;
  expiresAt: string;
  alreadyMember: boolean;
}

export interface NotificationDto {
  id: string;
  projectId: string | null;
  projectName: string | null;
  kind: "invite_accepted" | "change_requested" | "review_requested" | "submission_rejected";
  payload: Record<string, unknown>;
  readAt: string | null;
  createdAt: string;
}

/** POST /api/sync — 온체인 트랜잭션 결과를 오프체인 레코드에 반영 */
export type SyncKind = "project" | "task" | "task_update" | "agreement" | "submission" | "review";
/** removed: remove_task 확인 후 DB 행 삭제 */
export type SyncAction = "sent" | "failed" | "confirm" | "removed";

export interface ApiErrorBody {
  error: string;
  code: string;
}
