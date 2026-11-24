// ★ 공유 파일. docs/INTERFACE.md "에러"와 1:1. 새 에러는 맨 아래에만 추가한다 (코드 번호가 순서로 정해짐).

use anchor_lang::prelude::*;

#[error_code]
pub enum NfrError {
    #[msg("Project name is too long")]
    NameTooLong,
    #[msg("Task title is too long")]
    TitleTooLong,
    #[msg("Submission URI is too long")]
    UriTooLong,
    #[msg("String must not be empty")]
    EmptyString,
    #[msg("Deposit is below the minimum")]
    DepositTooSmall,
    #[msg("Deadline must be in the future")]
    DeadlineInPast,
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
    #[msg("Not enough members to lock")]
    NotEnoughMembers,
    #[msg("Too many tasks")]
    TooManyTasks,
    #[msg("Every member must have the same number of tasks (at least one)")]
    UnequalTaskCounts,
    #[msg("Not the task assignee")]
    NotAssignee,
    #[msg("Not allowed to review this task")]
    InvalidReviewer,
    #[msg("Deadline has passed")]
    DeadlinePassed,
    #[msg("Deadline has not been reached")]
    DeadlineNotReached,
    #[msg("Settlement already claimed")]
    AlreadyClaimed,
    #[msg("Nothing to claim")]
    NothingToClaim,
    #[msg("Math overflow")]
    MathOverflow,
}
