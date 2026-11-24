// 태스크 생성·제출·검토. 소유자: B
// 명세: docs/INTERFACE.md "Instructions"
// 환급 지급은 반드시 crate::vault::pay_out(A)을, 환급액 계산은 Project::next_refund를 쓴다.

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::NfrError;
use crate::state::*;

// ---------- 계정 (★ 계정 목록은 인터페이스. 바꾸면 §5 절차) ----------

#[derive(Accounts)]
pub struct CreateTask<'info> {
    #[account(mut)]
    pub leader: Signer<'info>,
    #[account(mut, has_one = leader @ NfrError::NotLeader)]
    pub project: Account<'info, Project>,
    #[account(
        init,
        payer = leader,
        space = 8 + Task::INIT_SPACE,
        seeds = [TASK_SEED, project.key().as_ref(), &project.task_count.to_le_bytes()],
        bump,
    )]
    pub task: Account<'info, Task>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct SubmitTask<'info> {
    pub assignee: Signer<'info>,
    pub project: Account<'info, Project>,
    #[account(
        mut,
        has_one = project,
        has_one = assignee @ NfrError::NotAssignee,
    )]
    pub task: Account<'info, Task>,
}

#[derive(Accounts)]
pub struct ReviewTask<'info> {
    pub reviewer: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    #[account(mut, has_one = project)]
    pub task: Account<'info, Task>,
    /// CHECK: 환급 수령 계정. `address = task.assignee` 제약으로 검증한다.
    #[account(mut, address = task.assignee @ NfrError::NotAssignee)]
    pub assignee: UncheckedAccount<'info>,
}

// ---------- 핸들러 ----------

/// Planning에서만. assignee는 멤버여야 하고, 그 멤버의 task_count += 1,
/// project.task_count += 1. emit TaskCreated.
#[allow(unused_variables)]
pub fn create_task(ctx: Context<CreateTask>, assignee: Pubkey, title: String) -> Result<()> {
    todo!("담당: B")
}

/// Active, 마감 전, Todo → InReview. emit TaskSubmitted.
#[allow(unused_variables)]
pub fn submit_task(ctx: Context<SubmitTask>, submission_uri: String) -> Result<()> {
    todo!("담당: B")
}

/// Active, 마감 전, InReview에서만.
/// 검토자: 담당자가 팀장이 아니면 팀장 / 담당자가 팀장이면 팀장 외 멤버. 본인 검토 불가.
/// approve → Approved + Project::next_refund 만큼 vault::pay_out, 멤버 완료 시 completed_members += 1
/// reject  → Todo, reject_count += 1
/// emit TaskReviewed.
#[allow(unused_variables)]
pub fn review_task(ctx: Context<ReviewTask>, approve: bool) -> Result<()> {
    todo!("담당: B")
}
