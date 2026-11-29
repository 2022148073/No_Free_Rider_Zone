// Cancel before start and return deposits. Spec: docs/INTERFACE.md
// Once a deadline condition passes before start (Active), anyone can cancel (no need for the leader to respond),
// and each depositor gets back only their own deposit, once. Payouts only through vault::pay_out (paid_out ≤ pool, rent kept).

use anchor_lang::prelude::*;

use crate::errors::NfrError;
use crate::events::*;
use crate::logic;
use crate::state::*;
use crate::vault;

use super::settle::{ClaimSettlement, ProjectClock};

/// Recruiting/Agreement/Signing → Cancelled. After cancelling, joining, tasks, agreement and submissions are all blocked by status checks.
pub fn cancel_project(ctx: Context<ProjectClock>) -> Result<()> {
    let now = Project::now()?;
    let p = &mut ctx.accounts.project;
    let pre_start = matches!(p.status, ProjectStatus::Recruiting | ProjectStatus::Agreement | ProjectStatus::Signing);
    let recruiting = p.status == ProjectStatus::Recruiting;
    require!(
        logic::can_cancel(pre_start, recruiting, p.members.len(), p.team_size, now, p.deposit_deadline, p.deadline),
        NfrError::NotCancellable
    );

    // While recruiting the pool is not locked yet → fix it to the actual deposits and use it as the payout cap
    if p.pool == 0 {
        p.pool = p
            .members
            .iter()
            .try_fold(0u64, |s, m| s.checked_add(m.deposited))
            .ok_or(NfrError::MathOverflow)?;
    }
    p.status = ProjectStatus::Cancelled;
    emit!(ProjectCancelled { project: p.key(), pool: p.pool });
    Ok(())
}

/// Returns only what the caller deposited, once, from a cancelled project (claimed prevents repeats; amount = deposited).
pub fn withdraw_deposit(ctx: Context<ClaimSettlement>) -> Result<()> {
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Cancelled, NfrError::InvalidStatus);
    let i = p.member_index(&member).ok_or(NfrError::NotMember)?;
    require!(!p.members[i].claimed, NfrError::AlreadyClaimed);
    let amount = p.members[i].deposited;
    require!(amount > 0, NfrError::NothingToClaim);

    p.members[i].claimed = true;
    p.members[i].refunded = p.members[i].refunded.checked_add(amount).ok_or(NfrError::MathOverflow)?;
    vault::pay_out(p, &ctx.accounts.member.to_account_info(), amount)?;

    emit!(DepositWithdrawn { project: p.key(), member, amount });
    Ok(())
}
