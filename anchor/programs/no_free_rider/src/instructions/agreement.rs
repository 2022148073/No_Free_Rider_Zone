// Agreement: create/update/remove tasks, propose/sign the agreement, request changes (S7–S10). Spec: docs/INTERFACE.md
// Tasks change only in the Agreement stage. From Signing on, the money rules (assignees, points) are fixed.

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::NfrError;
use crate::events::*;
use crate::state::*;

#[derive(Accounts)]
pub struct CreateTask<'info> {
    #[account(mut)]
    pub author: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    #[account(
        init,
        payer = author,
        space = 8 + Task::INIT_SPACE,
        seeds = [TASK_SEED, project.key().as_ref(), &project.task_count.to_le_bytes()],
        bump,
    )]
    pub task: Account<'info, Task>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateTask<'info> {
    pub author: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    #[account(mut, has_one = project @ NfrError::AccountMismatch)]
    pub task: Account<'info, Task>,
}

#[derive(Accounts)]
pub struct RemoveTask<'info> {
    pub author: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    #[account(mut, has_one = project @ NfrError::AccountMismatch, has_one = payer @ NfrError::AccountMismatch, close = payer)]
    pub task: Account<'info, Task>,
    /// CHECK: account that gets the rent back. Must equal `task.payer` (has_one)
    #[account(mut)]
    pub payer: UncheckedAccount<'info>,
}

/// Shared by propose_agreement, sign_agreement and request_changes
#[derive(Accounts)]
pub struct AgreementAction<'info> {
    pub member: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
}

fn require_member(p: &Project, wallet: &Pubkey) -> Result<usize> {
    p.member_index(wallet).ok_or_else(|| error!(NfrError::NotMember))
}

fn require_points(points: u16) -> Result<()> {
    require!((1..=TOTAL_POINTS).contains(&points), NfrError::PointsOutOfRange);
    Ok(())
}

/// Adds (add=true) or subtracts a member's assigned points and task count
fn adjust_member(p: &mut Project, assignee: usize, points: u16, add: bool) -> Result<()> {
    let m = &mut p.members[assignee];
    if add {
        m.points = m.points.checked_add(points).ok_or(NfrError::MathOverflow)?;
        m.task_count = m.task_count.checked_add(1).ok_or(NfrError::MathOverflow)?;
        p.total_points = p.total_points.checked_add(points).ok_or(NfrError::MathOverflow)?;
    } else {
        m.points = m.points.checked_sub(points).ok_or(NfrError::MathOverflow)?;
        m.task_count = m.task_count.checked_sub(1).ok_or(NfrError::MathOverflow)?;
        p.total_points = p.total_points.checked_sub(points).ok_or(NfrError::MathOverflow)?;
    }
    Ok(())
}

/// A member creates a task in the Agreement stage. The assignee must also be a member.
pub fn create_task(ctx: Context<CreateTask>, assignee: Pubkey, points: u16, content_hash: [u8; 32]) -> Result<()> {
    let author = ctx.accounts.author.key();
    let project_key = ctx.accounts.project.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Agreement, NfrError::InvalidStatus);
    require_member(p, &author)?;
    let a = require_member(p, &assignee)?;
    require_points(points)?;
    require!(p.task_count < MAX_TASKS, NfrError::TooManyTasks);

    adjust_member(p, a, points, true)?;
    let index = p.task_count;
    p.task_count += 1;
    p.live_tasks += 1;

    let t = &mut ctx.accounts.task;
    t.project = project_key;
    t.index = index;
    t.assignee = assignee;
    t.original_assignee = None;
    t.points = points;
    t.content_hash = content_hash;
    t.status = TaskStatus::Todo;
    t.payer = author;
    t.bump = ctx.bumps.task;

    emit!(TaskSaved { project: project_key, task: t.key(), index, assignee, points, content_hash });
    Ok(())
}

/// Changes assignee, points and content hash in the Agreement stage.
pub fn update_task(ctx: Context<UpdateTask>, assignee: Pubkey, points: u16, content_hash: [u8; 32]) -> Result<()> {
    let author = ctx.accounts.author.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Agreement, NfrError::InvalidStatus);
    require_member(p, &author)?;
    let new_a = require_member(p, &assignee)?;
    require_points(points)?;

    let t = &mut ctx.accounts.task;
    let old_a = require_member(p, &t.assignee)?;
    adjust_member(p, old_a, t.points, false)?;
    adjust_member(p, new_a, points, true)?;
    t.assignee = assignee;
    t.points = points;
    t.content_hash = content_hash;

    emit!(TaskSaved { project: p.key(), task: t.key(), index: t.index, assignee, points, content_hash });
    Ok(())
}

/// Removes a task in the Agreement stage. The account rent goes back to its creator.
pub fn remove_task(ctx: Context<RemoveTask>) -> Result<()> {
    let author = ctx.accounts.author.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Agreement, NfrError::InvalidStatus);
    require_member(p, &author)?;

    let t = &ctx.accounts.task;
    let a = require_member(p, &t.assignee)?;
    adjust_member(p, a, t.points, false)?;
    p.live_tasks = p.live_tasks.checked_sub(1).ok_or(NfrError::MathOverflow)?;

    emit!(TaskRemoved { project: p.key(), task: t.key(), index: t.index });
    Ok(())
}

/// Signature request (S7 → S10). Only when points total 100 and every member has at least one task.
/// agreement_hash = sha256 of the off-chain agreement (task list, points, assignees, content hashes, deposit, deadlines).
pub fn propose_agreement(ctx: Context<AgreementAction>, agreement_hash: [u8; 32]) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Agreement, NfrError::InvalidStatus);
    require_member(p, &member)?;
    require!(p.live_tasks > 0 && p.total_points == TOTAL_POINTS, NfrError::PointsTotalNot100);
    require!(p.members.iter().all(|m| m.task_count > 0), NfrError::MemberWithoutTask);
    require!(Project::now()? < p.deadline, NfrError::InvalidDeadline);

    p.agreement_hash = agreement_hash;
    p.agreement_version = p.agreement_version.checked_add(1).ok_or(NfrError::MathOverflow)?;
    p.status = ProjectStatus::Signing;
    for m in p.members.iter_mut() {
        m.signed = false;
    }
    emit!(AgreementProposed { project: p.key(), agreement_hash, version: p.agreement_version });
    Ok(())
}

/// Signs the agreement. Must match the proposed hash. The project starts (Active) when everyone has signed.
pub fn sign_agreement(ctx: Context<AgreementAction>, agreement_hash: [u8; 32]) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Signing, NfrError::InvalidStatus);
    let i = require_member(p, &member)?;
    require!(agreement_hash == p.agreement_hash, NfrError::AgreementHashMismatch);
    require!(!p.members[i].signed, NfrError::AlreadySigned);
    require!(Project::now()? < p.deadline, NfrError::InvalidDeadline);

    p.members[i].signed = true;
    emit!(AgreementSigned { project: p.key(), member, agreement_hash });
    if p.members.iter().all(|m| m.signed) {
        p.status = ProjectStatus::Active;
        emit!(ProjectStarted { project: p.key(), agreement_hash });
    }
    Ok(())
}

/// Change request while signing → back to Agreement and all signatures cleared. The reason is off-chain.
pub fn request_changes(ctx: Context<AgreementAction>) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Signing, NfrError::InvalidStatus);
    require_member(p, &member)?;

    p.status = ProjectStatus::Agreement;
    for m in p.members.iter_mut() {
        m.signed = false;
    }
    emit!(ChangesRequested { project: p.key(), member });
    Ok(())
}
