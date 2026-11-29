// Deposits and payouts. pay_out is the only path for lamports to leave a Project account (ARCHITECTURE.md security model).

use anchor_lang::prelude::*;
use anchor_lang::system_program::{transfer, Transfer};

use crate::errors::NfrError;
use crate::state::Project;

/// Deposit from the `from` wallet into the `project` vault (System Program transfer CPI)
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

/// Pays from the `project` vault to `to`. The account is program-owned, so lamports move directly.
/// - Total paid out (paid_out) never exceeds the locked pool
/// - The vault stays at or above the rent-exempt minimum after paying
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
