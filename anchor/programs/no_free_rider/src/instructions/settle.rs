// Deadline → cleanup period → settlement → claims (S14, S15). Spec: docs/INTERFACE.md

use anchor_lang::prelude::*;

use crate::errors::NfrError;
use crate::events::*;
use crate::logic;
use crate::state::*;
use crate::vault;

/// Shared by end_work_period and settle_project (anyone can call; progress depends only on time)
#[derive(Accounts)]
pub struct ProjectClock<'info> {
    pub caller: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
}

#[derive(Accounts)]
pub struct ClaimSettlement<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
}

/// Opens the cleanup period after the work deadline (Active → Cleanup).
pub fn end_work_period(ctx: Context<ProjectClock>) -> Result<()> {
    let now = Project::now()?;
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Active, NfrError::InvalidStatus);
    require!(now >= p.deadline, NfrError::DeadlineNotReached);

    p.status = ProjectStatus::Cleanup;
    p.cleanup_ends_at = now.checked_add(p.cleanup_period).ok_or(NfrError::MathOverflow)?;
    emit!(CleanupStarted { project: p.key(), cleanup_ends_at: p.cleanup_ends_at });
    Ok(())
}

/// Settles after the cleanup period ends (Cleanup → Settled).
/// The remainder (unfinished task shares + division remainders) goes to members who finished all their tasks, or to everyone if none did.
pub fn settle_project(ctx: Context<ProjectClock>) -> Result<()> {
    let now = Project::now()?;
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Cleanup, NfrError::InvalidStatus);
    require!(now >= p.cleanup_ends_at, NfrError::CleanupNotEnded);

    let completers = p.members.iter().filter(|m| logic::is_completer(m.points, m.done_points)).count() as u8;
    p.settle_all = completers == 0;
    p.recipients = if p.settle_all { p.members.len() as u8 } else { completers };
    p.settlement_pool = p.pool.checked_sub(p.paid_out).ok_or(NfrError::MathOverflow)?;
    p.status = ProjectStatus::Settled;
    emit!(ProjectSettled { project: p.key(), settlement_pool: p.settlement_pool, recipients: p.recipients, settle_all: p.settle_all });
    Ok(())
}

/// Claims the settlement (once per member, to their own wallet only). NothingToClaim if not eligible.
pub fn claim_settlement(ctx: Context<ClaimSettlement>) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Settled, NfrError::InvalidStatus);
    let i = p.member_index(&member).ok_or(NfrError::NotMember)?;
    require!(!p.members[i].claimed, NfrError::AlreadyClaimed);
    let eligible = p.settle_all || logic::is_completer(p.members[i].points, p.members[i].done_points);
    require!(eligible, NfrError::NothingToClaim);

    let amount = logic::settlement_share(p.settlement_pool, p.recipients, p.claimed_recipients, p.settlement_paid)
        .ok_or(NfrError::NothingToClaim)?;
    p.claimed_recipients += 1;
    p.settlement_paid = p.settlement_paid.checked_add(amount).ok_or(NfrError::MathOverflow)?;
    p.members[i].claimed = true;
    p.members[i].settlement = amount;
    vault::pay_out(p, &ctx.accounts.member.to_account_info(), amount)?;

    emit!(SettlementClaimed { project: p.key(), member, amount });
    Ok(())
}
