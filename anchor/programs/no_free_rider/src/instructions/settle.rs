// 마감 정산·정산금 수령. 소유자: A
// 명세: docs/INTERFACE.md "Instructions"

use anchor_lang::prelude::*;

use crate::errors::NfrError;
use crate::state::*;

// ---------- 계정 (★ 계정 목록은 인터페이스. 바꾸면 §5 절차) ----------

#[derive(Accounts)]
pub struct SettleProject<'info> {
    /// 누구나 호출 가능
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

// ---------- 핸들러 ----------

/// Active, 마감 후 → Settled. settlement_pool = Σ(deposited - refunded). emit ProjectSettled.
#[allow(unused_variables)]
pub fn settle_project(ctx: Context<SettleProject>) -> Result<()> {
    todo!("담당: A")
}

/// Settled에서만, 멤버당 1회.
/// completed_members > 0: 완료자만 pool / completed_members (마지막 수령 완료자가 나머지까지)
/// completed_members == 0: 각자 본인 deposited - refunded
/// emit SettlementClaimed.
#[allow(unused_variables)]
pub fn claim_settlement(ctx: Context<ClaimSettlement>) -> Result<()> {
    todo!("담당: A")
}
