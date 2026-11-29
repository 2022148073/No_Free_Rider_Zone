// 서버 API(src/app/api/**) 호출. 브라우저 전용. 소유자: C
// 세션은 httpOnly 쿠키라 JS에서 읽지 않는다. 지갑 주소는 서버가 세션에서 정한다.

import type { AiDraftRequest, AiDraftResponse } from "@/server/ai/contract";

import type {
  AgreementDto,
  DraftDto,
  DraftTaskDto,
  InviteDto,
  InvitePreviewDto,
  NotificationDto,
  ProfileDto,
  ProjectDetailDto,
  ProjectDto,
  SessionDto,
  SubmissionDto,
  SyncAction,
  SyncKind,
  TaskContentDto,
  WorkingStyleDto,
} from "./types";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      method,
      credentials: "same-origin",
      headers: body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "NETWORK", "Could not reach the server. Check your connection.");
  }
  const data = (await res.json().catch(() => null)) as (T & { error?: string; code?: string }) | null;
  if (!res.ok) throw new ApiError(res.status, data?.code ?? "HTTP_ERROR", data?.error ?? `Request failed (${res.status}).`);
  return data as T;
}

const enc = encodeURIComponent;

export const api = {
  // 인증
  nonce: (wallet: string) => call<{ nonce: string; message: string; expiresAt: string }>("POST", "/api/auth/nonce", { wallet }),
  verify: (nonce: string, signature: string) => call<SessionDto>("POST", "/api/auth/verify", { nonce, signature }),
  session: () => call<SessionDto>("GET", "/api/auth/session"),
  logout: () => call<{ ok: true }>("DELETE", "/api/auth/session"),

  // 사용자
  saveProfile: (displayName: string) => call<ProfileDto>("PUT", "/api/me", { displayName }),

  // 프로젝트·초대
  listProjects: () => call<ProjectDto[]>("GET", "/api/projects"),
  createProject: (name: string, description: string) => call<ProjectDto>("POST", "/api/projects", { name, description }),
  project: (id: string) => call<ProjectDetailDto>("GET", `/api/projects/${enc(id)}`),
  createInvite: (projectId: string, maxUses: number, ttlHours: number) => call<InviteDto>("POST", `/api/projects/${enc(projectId)}/invites`, { maxUses, ttlHours }),
  previewInvite: (code: string) => call<InvitePreviewDto>("GET", `/api/invites/${enc(code)}`),
  acceptInvite: (code: string) => call<{ projectId: string }>("POST", `/api/invites/${enc(code)}`),

  // 오프체인 내용
  saveWorkingStyle: (projectId: string, style: WorkingStyleDto) => call<{ ok: true }>("PUT", `/api/projects/${enc(projectId)}/working-style`, style),
  saveTask: (projectId: string, taskId: string, t: { title: string; description: string; criteria: string[]; due: string; hours: number | null; why: string | null }) =>
    call<TaskContentDto>("PUT", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}`, t),
  deleteTask: (projectId: string, taskId: string) => call<{ ok: true }>("DELETE", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}`),
  saveDraft: (
    projectId: string,
    d: { id: string | null; brief: string; count: number; approach: "even" | "strengths"; tasks: DraftTaskDto[]; model: string | null; edited: boolean; regenerationsLeft: number },
  ) => call<DraftDto>("PUT", `/api/projects/${enc(projectId)}/draft`, d),
  closeDraft: (projectId: string, draftId: string, status: "applied" | "discarded") => call<{ ok: true }>("PATCH", `/api/projects/${enc(projectId)}/draft`, { draftId, status }),
  createAgreement: (projectId: string, body: unknown) => call<AgreementDto>("POST", `/api/projects/${enc(projectId)}/agreements`, body),
  requestChanges: (projectId: string, note: string) => call<{ ok: true }>("POST", `/api/projects/${enc(projectId)}/change-requests`, { note }),
  startTask: (projectId: string, taskId: string) => call<{ ok: true }>("POST", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/start`),
  submit: (projectId: string, taskId: string, s: { url: string; note: string; fileName: string | null; checked: number[] }) =>
    call<SubmissionDto>("POST", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/submissions`, s),
  /** 제출 첨부 파일 업로드 (multipart) */
  async uploadSubmissionFile(projectId: string, taskId: string, submissionId: string, file: File): Promise<void> {
    const form = new FormData();
    form.append("file", file);
    let res: Response;
    try {
      res = await fetch(`/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/submissions/${enc(submissionId)}/file`, { method: "POST", body: form, credentials: "same-origin" });
    } catch {
      throw new ApiError(0, "NETWORK", "Could not upload the file. Check your connection.");
    }
    if (!res.ok) {
      const data = (await res.json().catch(() => null)) as { error?: string; code?: string } | null;
      throw new ApiError(res.status, data?.code ?? "HTTP_ERROR", data?.error ?? `Upload failed (${res.status}).`);
    }
  },
  /** 첨부 파일 내려받기 주소 (같은 출처 쿠키로 인증) */
  submissionFileUrl: (projectId: string, taskId: string, submissionId: string) => `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/submissions/${enc(submissionId)}/file`,
  review: (projectId: string, taskId: string, r: { submissionId: string; decision: "approved" | "rejected"; reason: string }) =>
    call<{ id: string }>("POST", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/reviews`, r),

  // 알림
  notifications: () => call<NotificationDto[]>("GET", "/api/notifications"),
  markRead: (ids: string[]) => call<{ ok: true }>("PATCH", "/api/notifications", { ids }),

  // 온체인 결과 반영 (프로그램 연동 단계에서 사용)
  sync: (b: { kind: SyncKind; id: string; action: SyncAction; txSignature?: string; taskIndex?: number; version?: number }) =>
    call<{ status: string }>("POST", "/api/sync", b),

  // AI 초안 (DB 없이 동작)
  aiDraft: (req: AiDraftRequest) => call<AiDraftResponse>("POST", "/api/ai/draft", req),
};
