// 마감 → 정리 기간 → 정산 → 수령 (S14·S15). 명세: docs/INTERFACE.md

use anchor_lang::prelude::*;

use crate::errors::NfrError;
use crate::events::*;
use crate::logic;
use crate::state::*;
use crate::vault;

/// end_work_period, settle_project 공용 (누구나 호출 가능, 시간 조건으로만 진행)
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

/// 작업 마감이 지나면 정리 기간을 연다 (Active → Cleanup).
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

/// 정리 기간이 끝나면 정산한다 (Cleanup → Settled).
/// 남은 금액(미완료 태스크 몫 + 나눗셈 나머지)은 자기 태스크를 모두 끝낸 멤버에게, 없으면 전원에게 나눈다.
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

/// 정산금 수령 (멤버당 1회, 본인 지갑으로만). 대상이 아니면 NothingToClaim.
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
