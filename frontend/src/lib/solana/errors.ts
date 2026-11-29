// Maps chain errors to app errors. Owner: C
// Pages catch `e instanceof NfrzError`, branch on `e.code`, and show errorMessage(code) to users.

import type { ClientErrorName, NfrErrorName } from "./types";

export type NfrzErrorCode = NfrErrorName | ClientErrorName;

export class NfrzError extends Error {
  constructor(
    public readonly code: NfrzErrorCode,
    message?: string,
    /** Transaction that was sent (TxTimeout, TxFailed). Check its status with this signature instead of resending */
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
