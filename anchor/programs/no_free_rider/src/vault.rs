// 보증금 입금·지급 헬퍼. 소유자: A
// Project 계정에서 lamports가 나가는 경로는 반드시 pay_out 하나로 통일한다 (ARCHITECTURE.md 보안 모델).
// 시그니처는 anchor/CLAUDE.md "모듈 간 내부 계약"에 고정.

use anchor_lang::prelude::*;

use crate::state::Project;

/// `from` 지갑 → `project` 계정으로 `lamports` 입금 (System Program `transfer` CPI).
///
/// 구현 힌트: `anchor_lang::system_program::{transfer, Transfer}`.
/// Anchor 1.x에서는 `CpiContext::new(<program id>, accounts)` 형태다 (AccountInfo가 아니라 Pubkey).
#[allow(unused_variables)]
pub(crate) fn collect_deposit<'info>(
    from: &Signer<'info>,
    project: &Account<'info, Project>,
    system_program: &Program<'info, System>,
    lamports: u64,
) -> Result<()> {
    todo!("담당: A")
}

/// `project` 계정 → `to`로 `lamports` 지급.
/// Project는 프로그램 소유 계정이므로 CPI 없이 lamports를 직접 옮긴다.
/// 지급 후 project 잔액이 rent-exempt 최소액 아래로 내려가면 실패해야 한다.
#[allow(unused_variables)]
pub(crate) fn pay_out<'info>(
    project: &Account<'info, Project>,
    to: &AccountInfo<'info>,
    lamports: u64,
) -> Result<()> {
    todo!("담당: A")
}
