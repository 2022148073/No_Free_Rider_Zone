// 보증금 입금·지급. Project 계정에서 lamports가 나가는 경로는 pay_out 하나뿐이다 (ARCHITECTURE.md 보안 모델).

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::errors::NfrError;
use crate::state::Project;

/// `from` 지갑 → `project` 금고로 입금 (System Program transfer CPI)
pub(crate) fn collect_deposit<'info>(
    from: &Signer<'info>,
    project: &Account<'info, Project>,
    system_program: &Program<'info, System>,
    lamports: u64,
) -> Result<()> {
    transfer(
        CpiContext::new(
            system_program.key(),
            Transfer { from: from.to_account_info(), to: project.to_account_info() },
        ),
        lamports,
    )
}

/// `project` 금고 → `to`로 지급. 프로그램 소유 계정이라 lamports를 직접 옮긴다.
/// - 누적 지급액(paid_out)이 확정 풀(pool)을 넘지 않는다
/// - 지급 후에도 금고는 rent-exempt 최소액 이상을 유지한다
pub(crate) fn pay_out<'info>(project: &mut Account<'info, Project>, to: &AccountInfo<'info>, lamports: u64) -> Result<()> {
    if lamports == 0 {
        return Ok(());
    }
    let paid_out = project.paid_out.checked_add(lamports).ok_or(NfrError::MathOverflow)?;
    require!(paid_out <= project.pool, NfrError::PayoutExceedsPool);

    let info = project.to_account_info();
    let min = Rent::get()?.minimum_balance(info.data_len());
    let remaining = info.lamports().checked_sub(lamports).ok_or(NfrError::VaultBelowRent)?;
    require!(remaining >= min, NfrError::VaultBelowRent);

    project.paid_out = paid_out;
    info.sub_lamports(lamports)?;
    to.add_lamports(lamports)?;
    Ok(())
}
