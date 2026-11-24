// 프로젝트 생성·참여·멤버 확정·시작. 소유자: A
// 명세: docs/INTERFACE.md "Instructions"

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::NfrError;
use crate::state::*;

// ---------- 계정 (★ 계정 목록은 인터페이스. 바꾸면 §5 절차) ----------

#[derive(Accounts)]
#[instruction(project_id: u64)]
pub struct CreateProject<'info> {
    #[account(mut)]
    pub leader: Signer<'info>,
    #[account(
        init,
        payer = leader,
        space = 8 + Project::INIT_SPACE,
        seeds = [PROJECT_SEED, leader.key().as_ref(), &project_id.to_le_bytes()],
        bump,
    )]
    pub project: Account<'info, Project>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct JoinProject<'info> {
    #[account(mut)]
    pub member: Signer<'info>,
    #[account(mut)]
    pub project: Account<'info, Project>,
    pub system_program: Program<'info, System>,
}

/// lock_members, start_project 공용
#[derive(Accounts)]
pub struct LeaderOnly<'info> {
    pub leader: Signer<'info>,
    #[account(mut, has_one = leader @ NfrError::NotLeader)]
    pub project: Account<'info, Project>,
}

// ---------- 핸들러 ----------

/// 팀장이 members[0]이 되고 보증금을 즉시 입금한다. emit ProjectCreated.
#[allow(unused_variables)]
pub fn create_project(
    ctx: Context<CreateProject>,
    project_id: u64,
    name: String,
    deposit_lamports: u64,
    deadline: i64,
) -> Result<()> {
    todo!("담당: A")
}

/// Recruiting에서만. 보증금 입금 후 members에 추가. emit MemberJoined.
#[allow(unused_variables)]
pub fn join_project(ctx: Context<JoinProject>) -> Result<()> {
    todo!("담당: A")
}

/// Recruiting → Planning. 멤버 MIN_MEMBERS 이상. emit MembersLocked.
#[allow(unused_variables)]
pub fn lock_members(ctx: Context<LeaderOnly>) -> Result<()> {
    todo!("담당: A")
}

/// Planning → Active. 모든 멤버의 task_count가 같고 1 이상. emit ProjectStarted.
#[allow(unused_variables)]
pub fn start_project(ctx: Context<LeaderOnly>) -> Result<()> {
    todo!("담당: A")
}
