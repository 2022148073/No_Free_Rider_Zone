// 태스크 제출·검토(2/3 승인 → 포인트 비례 환급)·인수 (S12·S13·S14). 명세: docs/INTERFACE.md

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::NfrError;
use crate::events::*;
use crate::logic;
use crate::state::*;
use crate::vault;

#[derive(Accounts)]
pub struct SubmitTask<'info> {
    pub assignee: Signer<'info>,
    pub project: Account<'info, Project>,
    #[account(
        mut,
        has_one = project @ NfrError::AccountMismatch,
        has_one = assignee @ NfrError::NotAssignee,
    )]
    pub task: Account<'info, Task>,
}

#[derive(Accounts)]
pub struct ReviewTask<'info> {
    pub reviewer: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    #[account(mut, has_one = project @ NfrError::AccountMismatch)]
    pub task: Account<'info, Task>,
    /// CHECK: 환급 수령 계정. `task.assignee`와 같아야 한다 → 임의의 지갑으로 환급 불가
    #[account(mut, address = task.assignee @ NfrError::AccountMismatch)]
    pub assignee: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct TakeOverTask<'info> {
    pub member: Signer<'info>,
    pub project: Account<'info, Project>,
    #[account(mut, has_one = project @ NfrError::AccountMismatch)]
    pub task: Account<'info, Task>,
}

/// 담당자가 결과물을 제출한다 (Todo → InReview). 진행 중이면 마감 전, 정리 기간이면 정리 종료 전.
pub fn submit_task(ctx: Context<SubmitTask>, submission_hash: [u8; 32]) -> Result<()> {
    let p = &ctx.accounts.project;
    let now = Project::now()?;
    require!(p.in_work_window(now), NfrError::OutsideWorkWindow);

    let t = &mut ctx.accounts.task;
    require!(t.status == TaskStatus::Todo, NfrError::InvalidTaskStatus);
    t.status = TaskStatus::InReview;
    t.submission_hash = submission_hash;
    t.submitted_at = now;
    t.approvals = 0;

    emit!(TaskSubmitted { project: p.key(), task: t.key(), assignee: t.assignee, submission_hash });
    Ok(())
}

/// 담당자를 뺀 멤버가 검토한다. 멤버당 1표.
/// - 승인: 2/3 기준을 채우면 Done + 포인트 비례 금액을 담당자에게 지급
/// - 반려: Todo로 되돌리고 승인 기록을 지운다 (사유는 오프체인)
pub fn review_task(ctx: Context<ReviewTask>, approve: bool) -> Result<()> {
    let reviewer = ctx.accounts.reviewer.key();
    let now = Project::now()?;
    let p = &mut ctx.accounts.project;
    let t = &mut ctx.accounts.task;
    require!(p.in_work_window(now), NfrError::OutsideWorkWindow);
    require!(t.status == TaskStatus::InReview, NfrError::InvalidTaskStatus);
    let r = p.member_index(&reviewer).ok_or(NfrError::NotMember)?;
    require!(reviewer != t.assignee, NfrError::SelfReview);
    require!(!logic::has_voted(t.approvals, r), NfrError::AlreadyVoted);

    if !approve {
        t.status = TaskStatus::Todo;
        t.approvals = 0;
        t.reject_count = t.reject_count.saturating_add(1);
        emit!(TaskReviewed { project: p.key(), task: t.key(), reviewer, approved: false, approvals: 0, refunded: 0 });
        return Ok(());
    }

    t.approvals |= 1u8 << r;
    let mut refunded = 0;
    if logic::approval_count(t.approvals) >= p.required_approvals() {
        refunded = logic::task_value(p.pool, t.points, TOTAL_POINTS).ok_or(NfrError::MathOverflow)?;
        t.status = TaskStatus::Done;
        t.done_at = now;
        t.refunded = refunded;

        let a = p.member_index(&t.assignee).ok_or(NfrError::NotMember)?;
        let m = &mut p.members[a];
        m.refunded = m.refunded.checked_add(refunded).ok_or(NfrError::MathOverflow)?;
        // 원래 담당자가 직접 끝낸 경우만 "완료" 포인트로 센다 (인수한 태스크는 인수 보상)
        if t.original_assignee.is_none_or(|o| o == t.assignee) {
            m.done_points = m.done_points.checked_add(t.points).ok_or(NfrError::MathOverflow)?;
        }
        vault::pay_out(p, &ctx.accounts.assignee.to_account_info(), refunded)?;
    }
    emit!(TaskReviewed { project: p.key(), task: t.key(), reviewer, approved: true, approvals: t.approvals, refunded });
    Ok(())
}

/// 정리 기간에 다른 사람의 미완료(Todo) 태스크를 인수한다. 완료하면 금액은 인수한 사람이 받는다.
pub fn take_over_task(ctx: Context<TakeOverTask>) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &ctx.accounts.project;
    let now = Project::now()?;
    require!(p.status == ProjectStatus::Cleanup && now < p.cleanup_ends_at, NfrError::InvalidStatus);
    p.member_index(&member).ok_or(NfrError::NotMember)?;

    let t = &mut ctx.accounts.task;
    require!(t.status == TaskStatus::Todo && t.assignee != member, NfrError::NotTakeable);
    let from = t.assignee;
    if t.original_assignee.is_none() {
        t.original_assignee = Some(from);
    }
    t.assignee = member;
    t.submission_hash = [0; 32];
    t.approvals = 0;

    emit!(TaskTakenOver { project: p.key(), task: t.key(), from, to: member });
    Ok(())
}
