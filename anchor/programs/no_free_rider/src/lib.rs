// ★ Shared file. Adding or changing instructions follows the root CLAUDE.md §5 process.
// Dispatch only. Logic is in instructions/*.rs, math in logic.rs.

use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod logic;
pub mod state;
pub mod vault;

pub use instructions::*;

// Program ID synced with `anchor keys sync` from the deploy keypair (docs/DEPLOYMENT.md).
declare_id!("2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK");

#[program]
pub mod no_free_rider {
    use super::*;

    // ---------- Recruiting (S3–S5) ----------

    #[allow(clippy::too_many_arguments)]
    pub fn create_project(
        ctx: Context<CreateProject>,
        project_id: u64,
        meta_hash: [u8; 32],
        deposit_lamports: u64,
        team_size: u8,
        deposit_deadline: i64,
        deadline: i64,
        cleanup_period: i64,
    ) -> Result<()> {
        instructions::project::create_project(ctx, project_id, meta_hash, deposit_lamports, team_size, deposit_deadline, deadline, cleanup_period)
    }

    pub fn join_project(ctx: Context<JoinProject>) -> Result<()> {
        instructions::project::join_project(ctx)
    }

    pub fn lock_members(ctx: Context<LockMembers>) -> Result<()> {
        instructions::project::lock_members(ctx)
    }

    // ---------- Agreement (S7–S10) ----------

    pub fn create_task(ctx: Context<CreateTask>, assignee: Pubkey, points: u16, content_hash: [u8; 32]) -> Result<()> {
        instructions::agreement::create_task(ctx, assignee, points, content_hash)
    }

    pub fn update_task(ctx: Context<UpdateTask>, assignee: Pubkey, points: u16, content_hash: [u8; 32]) -> Result<()> {
        instructions::agreement::update_task(ctx, assignee, points, content_hash)
    }

    pub fn remove_task(ctx: Context<RemoveTask>) -> Result<()> {
        instructions::agreement::remove_task(ctx)
    }

    pub fn propose_agreement(ctx: Context<AgreementAction>, agreement_hash: [u8; 32]) -> Result<()> {
        instructions::agreement::propose_agreement(ctx, agreement_hash)
    }

    pub fn sign_agreement(ctx: Context<AgreementAction>, agreement_hash: [u8; 32]) -> Result<()> {
        instructions::agreement::sign_agreement(ctx, agreement_hash)
    }

    pub fn request_changes(ctx: Context<AgreementAction>) -> Result<()> {
        instructions::agreement::request_changes(ctx)
    }

    // ---------- Work (S11–S13) ----------

    pub fn submit_task(ctx: Context<SubmitTask>, submission_hash: [u8; 32]) -> Result<()> {
        instructions::task::submit_task(ctx, submission_hash)
    }

    pub fn review_task(ctx: Context<ReviewTask>, approve: bool) -> Result<()> {
        instructions::task::review_task(ctx, approve)
    }

    // ---------- Cleanup and settlement (S14, S15) ----------

    pub fn end_work_period(ctx: Context<ProjectClock>) -> Result<()> {
        instructions::settle::end_work_period(ctx)
    }

    pub fn take_over_task(ctx: Context<TakeOverTask>) -> Result<()> {
        instructions::task::take_over_task(ctx)
    }

    pub fn settle_project(ctx: Context<ProjectClock>) -> Result<()> {
        instructions::settle::settle_project(ctx)
    }

    pub fn claim_settlement(ctx: Context<ClaimSettlement>) -> Result<()> {
        instructions::settle::claim_settlement(ctx)
    }

    // ---------- Cancel before start and return deposits ----------

    pub fn cancel_project(ctx: Context<ProjectClock>) -> Result<()> {
        instructions::cancel::cancel_project(ctx)
    }

    pub fn withdraw_deposit(ctx: Context<ClaimSettlement>) -> Result<()> {
        instructions::cancel::withdraw_deposit(ctx)
    }
}
