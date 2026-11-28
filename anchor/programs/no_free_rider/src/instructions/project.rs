// 프로젝트 생성·참여·멤버 확정 (S3·S4·S5). 명세: docs/INTERFACE.md

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::errors::NfrError;
use crate::events::*;
use crate::state::*;
use crate::vault;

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

#[derive(Accounts)]
pub struct LockMembers<'info> {
    pub leader: Signer<'info>,
    #[account(mut, has_one = leader @ NfrError::NotLeader)]
    pub project: Account<'info, Project>,
}

/// 팀장이 members[0]이 되고 보증금을 바로 예치한다. Recruiting.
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
    let now = Project::now()?;
    require!((MIN_MEMBERS..=MAX_MEMBERS).contains(&(team_size as usize)), NfrError::InvalidTeamSize);
    require!(deposit_lamports >= MIN_DEPOSIT_LAMPORTS, NfrError::DepositTooSmall);
    require!(now < deposit_deadline && deposit_deadline <= deadline, NfrError::InvalidDeadline);
    require!(cleanup_period > 0 && cleanup_period <= MAX_CLEANUP_PERIOD_SECS, NfrError::InvalidCleanupPeriod);

    let leader = ctx.accounts.leader.key();
    let p = &mut ctx.accounts.project;
    p.leader = leader;
    p.project_id = project_id;
    p.meta_hash = meta_hash;
    p.deposit_lamports = deposit_lamports;
    p.team_size = team_size;
    p.status = ProjectStatus::Recruiting;
    p.created_at = now;
    p.deposit_deadline = deposit_deadline;
    p.deadline = deadline;
    p.cleanup_period = cleanup_period;
    p.members = vec![MemberInfo {
        wallet: leader,
        deposited: deposit_lamports,
        points: 0,
        task_count: 0,
        done_points: 0,
        refunded: 0,
        signed: false,
        claimed: false,
        settlement: 0,
    }];
    p.bump = ctx.bumps.project;

    vault::collect_deposit(&ctx.accounts.leader, &ctx.accounts.project, &ctx.accounts.system_program, deposit_lamports)?;
    emit!(ProjectCreated { project: ctx.accounts.project.key(), leader, project_id, deposit_lamports, team_size });
    Ok(())
}

/// Recruiting, 입금 마감 전, 빈자리가 있을 때 보증금을 예치하고 참여한다.
pub fn join_project(ctx: Context<JoinProject>) -> Result<()> {
    let now = Project::now()?;
    let member = ctx.accounts.member.key();
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Recruiting, NfrError::InvalidStatus);
    require!(now <= p.deposit_deadline, NfrError::DepositWindowClosed);
    require!(p.member_index(&member).is_none(), NfrError::AlreadyMember);
    require!(p.members.len() < p.team_size as usize, NfrError::ProjectFull);

    let deposit = p.deposit_lamports;
    p.members.push(MemberInfo {
        wallet: member,
        deposited: deposit,
        points: 0,
        task_count: 0,
        done_points: 0,
        refunded: 0,
        signed: false,
        claimed: false,
        settlement: 0,
    });

    vault::collect_deposit(&ctx.accounts.member, &ctx.accounts.project, &ctx.accounts.system_program, deposit)?;
    emit!(MemberJoined { project: ctx.accounts.project.key(), member, deposited: deposit });
    Ok(())
}

/// 정원이 모두 차면 팀장이 멤버를 확정한다. 보증금 풀이 고정되고 Agreement로 넘어간다.
pub fn lock_members(ctx: Context<LockMembers>) -> Result<()> {
    let p = &mut ctx.accounts.project;
    require!(p.status == ProjectStatus::Recruiting, NfrError::InvalidStatus);
    require!(p.members.len() == p.team_size as usize, NfrError::TeamNotFull);

    let pool = p
        .members
        .iter()
        .try_fold(0u64, |acc, m| acc.checked_add(m.deposited))
        .ok_or(NfrError::MathOverflow)?;
    // 금고에 실제로 그만큼 있는지 확인 (rent 몫 제외)
    let info = p.to_account_info();
    let min = Rent::get()?.minimum_balance(info.data_len());
    require!(info.lamports() >= min.checked_add(pool).ok_or(NfrError::MathOverflow)?, NfrError::PayoutExceedsPool);

    p.pool = pool;
    p.status = ProjectStatus::Agreement;
    emit!(MembersLocked { project: p.key(), pool });
    Ok(())
}
