// 체인 에러를 앱 에러로 정리한다. 소유자: C
// 페이지는 `e instanceof NfrzError`로 받아 `e.code`로 분기하고, 사용자 문구는 errorMessage(code)를 쓴다.

import type { ClientErrorName, NfrErrorName } from "./types";

export type NfrzErrorCode = NfrErrorName | ClientErrorName;

export class NfrzError extends Error {
  constructor(
    public readonly code: NfrzErrorCode,
    message?: string,
    /** 전송된 트랜잭션 (TxTimeout·TxFailed). 이 서명으로 상태를 확인하고 같은 요청을 다시 보내지 않는다 */
    public readonly signature?: string,
  ) {
    super(message ?? MESSAGES[code] ?? code);
    this.name = "NfrzError";
  }
}

const MESSAGES: Record<NfrzErrorCode, string> = {
  InvalidTeamSize: "Team size must be between 2 and 6.",
  DepositTooSmall: "The deposit is below the minimum.",
  InvalidDeadline: "Check the deadlines.",
  InvalidCleanupPeriod: "The cleanup period is out of range.",
  InvalidStatus: "This action isn't available at the current project stage.",
  InvalidTaskStatus: "This action isn't available for the task's current status.",
  NotLeader: "Only the team leader can do this.",
  NotMember: "You are not a member of this project.",
  AlreadyMember: "You already joined this project.",
  ProjectFull: "This team is already full.",
  DepositWindowClosed: "The deposit window has closed.",
  TeamNotFull: "Every seat must be filled first.",
  TooManyTasks: "No more tasks can be added.",
  PointsOutOfRange: "Points must be between 1 and 100.",
  PointsTotalNot100: "Task points must total 100.",
  MemberWithoutTask: "Every member needs at least one task.",
  AgreementHashMismatch: "The agreement changed. Reload and review it again.",
  AlreadySigned: "You already signed.",
  NotAssignee: "This is not your task.",
  SelfReview: "You can't review your own task.",
  AlreadyVoted: "You already reviewed this submission.",
  OutsideWorkWindow: "Submissions and reviews are closed.",
  DeadlineNotReached: "The deadline hasn't passed yet.",
  CleanupNotEnded: "The cleanup period hasn't ended yet.",
  NotTakeable: "This task can't be taken over.",
  AlreadyClaimed: "You already claimed your settlement.",
  NothingToClaim: "There is nothing for you to claim.",
  PayoutExceedsPool: "Payout would exceed the deposited pool.",
  VaultBelowRent: "The project vault balance is too low.",
  AccountMismatch: "Account mismatch.",
  MathOverflow: "Amount calculation error.",
  NotCancellable: "This project can't be cancelled: it has started or its deadline hasn't passed.",
  WalletNotConnected: "Connect your wallet first.",
  UserRejected: "The request was rejected in your wallet.",
  TxFailed: "The transaction failed on-chain.",
  TxTimeout: "The transaction was sent but is not confirmed yet. It will be checked again — don't resend it.",
  NotFound: "Not found.",
  Unknown: "Something went wrong.",
};

export function errorMessage(e: unknown): string {
  if (e instanceof NfrzError) return e.message || MESSAGES[e.code];
  if (e instanceof Error && e.message) return e.message;
  return MESSAGES.Unknown;
}
