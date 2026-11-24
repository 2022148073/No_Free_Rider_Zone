// ★ 공유 파일. instruction 추가·변경은 루트 CLAUDE.md §5 절차를 따른다.
// 여기는 디스패치만 한다. 실제 로직은 instructions/*.rs에 있다.

use anchor_lang::prelude::*;

pub mod constants;
pub mod errors;
pub mod events;
pub mod instructions;
pub mod state;
pub mod vault;

pub use instructions::*;

// 뼈대용 임시 ID. D가 배포 키페어를 만든 뒤 `anchor keys sync`로 갱신한다.
declare_id!("JCLEuVdKYJhWCgpbRYhN1NLpKaJvFdZRi5zxM5Ma7KGp");

#[program]
pub mod no_free_rider {
    use super::*;

    // ---------- A: 프로젝트·보증금 (instructions/project.rs) ----------

    pub fn create_project(
        ctx: Context<CreateProject>,
        project_id: u64,
        name: String,
        deposit_lamports: u64,
        deadline: i64,
    ) -> Result<()> {
        instructions::project::create_project(ctx, project_id, name, deposit_lamports, deadline)
    }

    pub fn join_project(ctx: Context<JoinProject>) -> Result<()> {
        instructions::project::join_project(ctx)
    }

    pub fn lock_members(ctx: Context<LeaderOnly>) -> Result<()> {
        instructions::project::lock_members(ctx)
    }

    pub fn start_project(ctx: Context<LeaderOnly>) -> Result<()> {
        instructions::project::start_project(ctx)
    }

    // ---------- B: 태스크 (instructions/task.rs) ----------

    pub fn create_task(ctx: Context<CreateTask>, assignee: Pubkey, title: String) -> Result<()> {
        instructions::task::create_task(ctx, assignee, title)
    }

    pub fn submit_task(ctx: Context<SubmitTask>, submission_uri: String) -> Result<()> {
        instructions::task::submit_task(ctx, submission_uri)
    }

    pub fn review_task(ctx: Context<ReviewTask>, approve: bool) -> Result<()> {
        instructions::task::review_task(ctx, approve)
    }

    // ---------- A: 정산 (instructions/settle.rs) ----------

    pub fn settle_project(ctx: Context<SettleProject>) -> Result<()> {
        instructions::settle::settle_project(ctx)
    }

    pub fn claim_settlement(ctx: Context<ClaimSettlement>) -> Result<()> {
        instructions::settle::claim_settlement(ctx)
    }
}
