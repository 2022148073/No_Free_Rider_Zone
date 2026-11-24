// ★ 공유 파일. docs/INTERFACE.md "이벤트"와 1:1. 발생은 각 instruction에서 `emit!(...)`.

use anchor_lang::prelude::*;

#[event]
pub struct ProjectCreated {
    pub project: Pubkey,
    pub leader: Pubkey,
    pub name: String,
    pub deposit_lamports: u64,
    pub deadline: i64,
}

#[event]
pub struct MemberJoined {
    pub project: Pubkey,
    pub member: Pubkey,
}

#[event]
pub struct MembersLocked {
    pub project: Pubkey,
    pub member_count: u8,
}

#[event]
pub struct TaskCreated {
    pub project: Pubkey,
    pub task: Pubkey,
    pub index: u32,
    pub assignee: Pubkey,
}

#[event]
pub struct ProjectStarted {
    pub project: Pubkey,
    pub task_count: u32,
}

#[event]
pub struct TaskSubmitted {
    pub project: Pubkey,
    pub task: Pubkey,
    pub assignee: Pubkey,
    pub submission_uri: String,
}

#[event]
pub struct TaskReviewed {
    pub project: Pubkey,
    pub task: Pubkey,
    pub reviewer: Pubkey,
    pub approved: bool,
    pub refunded: u64,
}

#[event]
pub struct ProjectSettled {
    pub project: Pubkey,
    pub settlement_pool: u64,
    pub completed_members: u8,
}

#[event]
pub struct SettlementClaimed {
    pub project: Pubkey,
    pub member: Pubkey,
    pub amount: u64,
}
