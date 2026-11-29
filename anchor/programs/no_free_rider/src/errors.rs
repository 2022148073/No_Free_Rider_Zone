// ★ Shared file. Matches docs/INTERFACE.md "Errors". Add new errors only at the bottom (codes follow the order).

use anchor_lang::prelude::*;

#[error_code]
pub enum NfrError {
    #[msg("Team size must be between 2 and 6")]
    InvalidTeamSize,
    #[msg("Deposit is below the minimum")]
    DepositTooSmall,
    #[msg("Deadlines must be in the future and ordered")]
    InvalidDeadline,
    #[msg("Cleanup period is out of range")]
    InvalidCleanupPeriod,
    #[msg("Project is not in the required status")]
    InvalidStatus,
    #[msg("Task is not in the required status")]
    InvalidTaskStatus,
    #[msg("Only the leader can do this")]
    NotLeader,
    #[msg("Not a project member")]
    NotMember,
    #[msg("Already a project member")]
    AlreadyMember,
    #[msg("Project is full")]
    ProjectFull,
    #[msg("Deposit window has closed")]
    DepositWindowClosed,
    #[msg("Every seat must be filled before locking members")]
    TeamNotFull,
    #[msg("Too many tasks")]
    TooManyTasks,
    #[msg("Points must be between 1 and 100")]
    PointsOutOfRange,
    #[msg("Task points must total 100")]
    PointsTotalNot100,
    #[msg("Every member needs at least one task")]
    MemberWithoutTask,
    #[msg("Agreement hash does not match the proposed agreement")]
    AgreementHashMismatch,
    #[msg("Already signed")]
    AlreadySigned,
    #[msg("Not the task assignee")]
    NotAssignee,
    #[msg("You cannot review your own task")]
    SelfReview,
    #[msg("Already reviewed this submission")]
    AlreadyVoted,
    #[msg("Outside the submission and review window")]
    OutsideWorkWindow,
    #[msg("The deadline has not been reached")]
    DeadlineNotReached,
    #[msg("The cleanup period has not ended")]
    CleanupNotEnded,
    #[msg("This task cannot be taken over")]
    NotTakeable,
    #[msg("Settlement already claimed")]
    AlreadyClaimed,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Payout would exceed the deposited pool")]
    PayoutExceedsPool,
    #[msg("Vault would fall below rent-exempt balance")]
    VaultBelowRent,
    #[msg("Account does not match")]
    AccountMismatch,
    #[msg("Math overflow")]
    MathOverflow,
    #[msg("Project cannot be cancelled: it has started or its deadline has not passed")]
    NotCancellable,
}
