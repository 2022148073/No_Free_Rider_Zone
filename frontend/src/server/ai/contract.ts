// AI 초안 API 계약 (POST /api/ai/draft). 서버·클라이언트가 함께 쓰는 순수 타입·상수. 소유자: C
// 비밀값·서버 전용 코드를 두지 않는다 (클라이언트 번들에 포함될 수 있음).
// 개인정보 보호: 팀원은 불투명한 별칭(m1~m6)으로만 보낸다. 지갑 주소·이름은 AI 요청에 넣지 않는다.

/** 업무 스타일 역할 목록 (lib/app/types.ts ROLES와 같은 값. AI 모듈을 UI와 독립시키려고 복사) */
export const AI_ROLES = ["Research", "Writing", "Slides/Design", "Presenting", "Coding", "Video", "Coordination"] as const;
export type AiRole = (typeof AI_ROLES)[number];

/** 스마트 컨트랙트 상한과 같다 (anchor constants.rs / NFR_LIMITS) */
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
  /** 불투명한 별칭 "m1"~"m6". 절대 지갑 주소나 이름을 넣지 않는다 */
  id: string;
  good: AiRole[];
  avoid: AiRole[];
  /** 주당 작업 가능 시간 */
  hours: number;
  /** 작업 불가 기간 YYYY-MM-DD, 없으면 "" */
  busyStart: string;
  busyEnd: string;
  notes: string;
}

export interface AiDraftRequest {
  project: {
    name: string;
    description: string;
    /** 수행 목표·요구사항 (과제 브리프) */
    brief: string;
    /** 프로젝트 마감일 YYYY-MM-DD. 태스크 마감은 이 날짜보다 앞서야 한다 */
    deadline: string;
    /** 오늘 날짜 YYYY-MM-DD (클라이언트 기준) */
    today: string;
  };
  members: AiMemberInput[];
  /** 희망 태스크 개수 (팀원 수 이상, 32 이하) */
  count: number;
  approach: AiApproach;
}

export interface AiDraftTask {
  title: string;
  description: string;
  criteria: string[];
  /** 요청의 members[].id 중 하나 */
  memberId: string;
  /** 1~100 정수, 전체 합 100 */
  points: number;
  /** 예상 작업 시간 */
  hours: number;
  /** YYYY-MM-DD, today 이상이고 프로젝트 마감일보다 앞 */
  due: string;
  /** 이 팀원에게 배정한 이유 */
  why: string;
}

export interface AiDraftResponse {
  tasks: AiDraftTask[];
  /** 실제로 응답한 모델 id */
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
