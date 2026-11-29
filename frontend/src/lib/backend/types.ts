// Off-chain data exchanged between the server API (src/app/api/**) and the client. Owner: C
// Values whose source of truth is on-chain (deposits, status, points, assignees, signatures, approvals, refunds, settlement) are not here.
// Exceptions: DraftTaskDto.assignee/points (AI draft proposal), AgreementDto.content (snapshot of the agreement hash input).

import type { Hash32 } from "@/lib/solana/types";

/** draft: DB only · pending: transaction sent · confirmed: on-chain hash verified · failed: failed (can retry) */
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
  /** Session expiry (Unix seconds) */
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
  /** When the assignee pressed "Start task" (in-progress marker, not an on-chain state) */
  startedAt: string | null;
  /** Pending revision to push with update_task after confirmation */
  pending: { content: TaskContentInput; hash: Hash32; txSignature: string | null } | null;
}

export interface DraftTaskDto extends TaskContentInput {
  id: string;
  hours: number | null;
  why: string | null;
  /** Proposed assignee wallet (draft) */
  assignee: string | null;
  /** Proposed points (draft) */
  points: number;
}

export interface DraftDto {
  id: string;
  brief: string;
  count: number;
  approach: "even" | "strengths";
  tasks: DraftTaskDto[];
  /** AI model id. null if not produced by the AI */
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
  /** Whether the attachment is stored on the server and can be downloaded */
  hasFile: boolean;
  reviews: ReviewDto[];
}

export interface ProjectDto {
  id: string;
  name: string;
  description: string;
  leader: string;
  /** create_project project_id (u64 as a decimal string) */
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

/** POST /api/sync — records on-chain transaction results on off-chain records */
export type SyncKind = "project" | "task" | "task_update" | "agreement" | "submission" | "review";
/** removed: delete the DB row after remove_task is confirmed */
export type SyncAction = "sent" | "failed" | "confirm" | "removed";

export interface ApiErrorBody {
  error: string;
  code: string;
}
