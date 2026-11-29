// Server API (src/app/api/**) calls. Browser only. Owner: C
// The session is an httpOnly cookie, never read by JS. The server derives the wallet from the session.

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
  // Auth
  nonce: (wallet: string) => call<{ nonce: string; message: string; expiresAt: string }>("POST", "/api/auth/nonce", { wallet }),
  verify: (nonce: string, signature: string) => call<SessionDto>("POST", "/api/auth/verify", { nonce, signature }),
  session: () => call<SessionDto>("GET", "/api/auth/session"),
  logout: () => call<{ ok: true }>("DELETE", "/api/auth/session"),

  // Users
  saveProfile: (displayName: string) => call<ProfileDto>("PUT", "/api/me", { displayName }),

  // Projects and invites
  listProjects: () => call<ProjectDto[]>("GET", "/api/projects"),
  createProject: (name: string, description: string) => call<ProjectDto>("POST", "/api/projects", { name, description }),
  project: (id: string) => call<ProjectDetailDto>("GET", `/api/projects/${enc(id)}`),
  createInvite: (projectId: string, maxUses: number, ttlHours: number) => call<InviteDto>("POST", `/api/projects/${enc(projectId)}/invites`, { maxUses, ttlHours }),
  previewInvite: (code: string) => call<InvitePreviewDto>("GET", `/api/invites/${enc(code)}`),
  acceptInvite: (code: string) => call<{ projectId: string }>("POST", `/api/invites/${enc(code)}`),

  // Off-chain content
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
  /** Upload a submission attachment (multipart) */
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
  /** Attachment download URL (authenticated by the same-origin cookie) */
  submissionFileUrl: (projectId: string, taskId: string, submissionId: string) => `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/submissions/${enc(submissionId)}/file`,
  review: (projectId: string, taskId: string, r: { submissionId: string; decision: "approved" | "rejected"; reason: string }) =>
    call<{ id: string }>("POST", `/api/projects/${enc(projectId)}/tasks/${enc(taskId)}/reviews`, r),

  // Notifications
  notifications: () => call<NotificationDto[]>("GET", "/api/notifications"),
  markRead: (ids: string[]) => call<{ ok: true }>("PATCH", "/api/notifications", { ids }),

  // Record on-chain results (confirmation)
  sync: (b: { kind: SyncKind; id: string; action: SyncAction; txSignature?: string; taskIndex?: number; version?: number }) =>
    call<{ status: string }>("POST", "/api/sync", b),

  // AI draft (works without the DB)
  aiDraft: (req: AiDraftRequest) => call<AiDraftResponse>("POST", "/api/ai/draft", req),
};
