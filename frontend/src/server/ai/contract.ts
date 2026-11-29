// AI draft API contract (POST /api/ai/draft). Pure types and constants shared by server and client. Owner: C
// No secrets or server-only code here (may be included in the client bundle).
// Privacy: members are sent only as opaque aliases (m1–m6). Wallet addresses and names never go into AI requests.

/** Working-style roles (same values as lib/app/types.ts ROLES; copied to keep the AI module independent of the UI) */
export const AI_ROLES = ["Research", "Writing", "Slides/Design", "Presenting", "Coding", "Video", "Coordination"] as const;
export type AiRole = (typeof AI_ROLES)[number];

/** Same as the smart contract limits (anchor constants.rs / NFR_LIMITS) */
export const AI_LIMITS = {
  minMembers: 2,
  maxMembers: 6,
  maxTasks: 32,
  totalPoints: 100,
  nameMax: 120,
  descriptionMax: 2000,
  briefMax: 10_000,
  notesMax: 500,
  titleMax: 120,
  taskDescriptionMax: 1000,
  criterionMax: 200,
  criteriaMax: 8,
  whyMax: 300,
  maxHoursPerWeek: 80,
  maxTaskHours: 200,
} as const;

export type AiApproach = "even" | "strengths";

export interface AiMemberInput {
  /** Opaque alias "m1"–"m6". Never a wallet address or name */
  id: string;
  good: AiRole[];
  avoid: AiRole[];
  /** Available work hours per week */
  hours: number;
  /** Unavailable period YYYY-MM-DD, or "" */
  busyStart: string;
  busyEnd: string;
  notes: string;
}

export interface AiDraftRequest {
  project: {
    name: string;
    description: string;
    /** Goals and requirements (assignment brief) */
    brief: string;
    /** Project deadline YYYY-MM-DD. Task due dates must be before it */
    deadline: string;
    /** Today YYYY-MM-DD (client time) */
    today: string;
  };
  members: AiMemberInput[];
  /** Requested number of tasks (at least the team size, at most 32) */
  count: number;
  approach: AiApproach;
}

export interface AiDraftTask {
  title: string;
  description: string;
  criteria: string[];
  /** One of the request's members[].id */
  memberId: string;
  /** Integer 1–100; all tasks total 100 */
  points: number;
  /** Estimated work hours */
  hours: number;
  /** YYYY-MM-DD, on or after today and before the project deadline */
  due: string;
  /** Why this member got the task */
  why: string;
}

export interface AiDraftResponse {
  tasks: AiDraftTask[];
  /** Model id that actually answered */
  model: string;
}

export type AiErrorCode =
  | "INVALID_INPUT"
  | "UNAUTHENTICATED"
  | "AI_NOT_CONFIGURED"
  | "AI_UPSTREAM"
  | "AI_BAD_RESPONSE"
  | "AI_TIMEOUT"
  | "RATE_LIMITED";

export interface AiErrorBody {
  error: string;
  code: AiErrorCode;
}

export const AI_ERROR_STATUS: Record<AiErrorCode, number> = {
  INVALID_INPUT: 400,
  UNAUTHENTICATED: 401,
  AI_NOT_CONFIGURED: 503,
  AI_UPSTREAM: 502,
  AI_BAD_RESPONSE: 502,
  AI_TIMEOUT: 504,
  RATE_LIMITED: 429,
};
