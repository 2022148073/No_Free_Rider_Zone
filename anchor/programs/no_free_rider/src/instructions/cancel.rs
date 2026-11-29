// 시작 전 취소·보증금 반환. 명세: docs/INTERFACE.md
// 시작(Active) 전에 마감 조건이 지나면 누구나 취소할 수 있고(팀장이 응답하지 않아도 된다),
// 예치한 멤버가 각자 자기 보증금만 한 번 돌려받는다. 지급은 vault::pay_out 하나로만 (paid_out ≤ pool, rent 보존).

use anchor_lang::prelude::*;

use crate::errors::NfrError;
use crate::events::*;
use crate::logic;
use crate::state::*;
use crate::vault;

use super::settle::{ClaimSettlement, ProjectClock};

/// Recruiting·Agreement·Signing → Cancelled. 취소 후에는 참여·태스크·합의·제출 경로가 모두 상태 검사로 막힌다.
pub fn cancel_project(ctx: Context<ProjectClock>) -> Result<()> {
    let now = Project::now()?;
    let p = &mut ctx.accounts.project;
    let pre_start = matches!(p.status, ProjectStatus::Recruiting | ProjectStatus::Agreement | ProjectStatus::Signing);
    let recruiting = p.status == ProjectStatus::Recruiting;
    require!(
        logic::can_cancel(pre_start, recruiting, p.members.len(), p.team_size, now, p.deposit_deadline, p.deadline),
        NfrError::NotCancellable
    );

    // 모집 중에는 풀이 아직 고정되지 않았다 → 실제 예치 합계로 고정해 반환 상한으로 쓴다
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

/// 취소된 프로젝트에서 본인이 예치한 금액만 1회 반환 (claimed로 중복 방지, 금액 = deposited).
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
