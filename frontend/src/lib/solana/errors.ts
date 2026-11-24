// 체인 에러를 앱 에러로 정리한다. 소유자: C
// 페이지는 `e instanceof NfrzError`로 받아 `e.code`로 분기하고, 사용자 문구는 errorMessage(code)를 쓴다.

import type { ClientErrorName, NfrErrorName } from "./types";

export type NfrzErrorCode = NfrErrorName | ClientErrorName;

export class NfrzError extends Error {
  constructor(
    public readonly code: NfrzErrorCode,
    message?: string,
  ) {
    super(message ?? code);
    this.name = "NfrzError";
  }
}

const MESSAGES: Record<NfrzErrorCode, string> = {
  NameTooLong: "프로젝트 이름이 너무 깁니다.",
  TitleTooLong: "태스크 제목이 너무 깁니다.",
  UriTooLong: "링크가 너무 깁니다.",
  EmptyString: "빈 값은 입력할 수 없습니다.",
  DepositTooSmall: "보증금이 최소 금액보다 적습니다.",
  DeadlineInPast: "마감일은 미래여야 합니다.",
  InvalidStatus: "지금 단계에서는 할 수 없는 작업입니다.",
  InvalidTaskStatus: "태스크 상태가 맞지 않습니다.",
  NotLeader: "팀장만 할 수 있습니다.",
  NotMember: "프로젝트 멤버가 아닙니다.",
  AlreadyMember: "이미 참여한 프로젝트입니다.",
  ProjectFull: "정원이 찼습니다.",
  NotEnoughMembers: "멤버가 부족합니다.",
  TooManyTasks: "태스크를 더 만들 수 없습니다.",
  UnequalTaskCounts: "모든 멤버에게 같은 수의 태스크를 배분해야 합니다.",
  NotAssignee: "본인 태스크가 아닙니다.",
  InvalidReviewer: "이 태스크를 검토할 권한이 없습니다.",
  DeadlinePassed: "마감이 지났습니다.",
  DeadlineNotReached: "아직 마감 전입니다.",
  AlreadyClaimed: "이미 정산금을 받았습니다.",
  NothingToClaim: "받을 정산금이 없습니다.",
  MathOverflow: "금액 계산 오류입니다.",
  WalletNotConnected: "지갑을 연결해 주세요.",
  UserRejected: "지갑에서 요청을 거절했습니다.",
  NotFound: "찾을 수 없습니다.",
  Unknown: "알 수 없는 오류가 발생했습니다.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof NfrzError) return MESSAGES[e.code];
  return MESSAGES.Unknown;
}
