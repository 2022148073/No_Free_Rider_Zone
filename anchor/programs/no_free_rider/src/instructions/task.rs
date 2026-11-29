// Task submit, review (2/3 approval → refund by points) and takeover (S12, S13, S14). Spec: docs/INTERFACE.md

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
    /// CHECK: account that receives the refund. Must equal `task.assignee` → refunds cannot go to an arbitrary wallet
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

/// The assignee submits the work (Todo → InReview). Before the deadline while active, before the cleanup end during cleanup.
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

/// Members other than the assignee review. One vote per member.
/// - Approve: when the 2/3 threshold is met, Done + pay the points-based amount to the assignee
/// - Reject: back to Todo and the approvals are cleared (the reason is off-chain)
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
        // Count as "done" points only when the original assignee finished it (a taken-over task pays a takeover reward)
        if t.original_assignee.is_none_or(|o| o == t.assignee) {
            m.done_points = m.done_points.checked_add(t.points).ok_or(NfrError::MathOverflow)?;
        }
        vault::pay_out(p, &ctx.accounts.assignee.to_account_info(), refunded)?;
    }
    emit!(TaskReviewed { project: p.key(), task: t.key(), reviewer, approved: true, approvals: t.approvals, refunded });
    Ok(())
}

/// Takes over someone else's unfinished (Todo) task during cleanup. On completion the taker receives the amount.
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
