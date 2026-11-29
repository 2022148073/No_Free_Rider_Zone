// ★ Shared file. Matches docs/INTERFACE.md "Events". Each instruction emits with `emit!(...)`.

use anchor_lang::prelude::*;

#[event]
pub struct ProjectCreated {
    pub project: Pubkey,
    pub leader: Pubkey,
    pub project_id: u64,
    pub deposit_lamports: u64,
    pub team_size: u8,
}

#[event]
pub struct MemberJoined {
    pub project: Pubkey,
    pub member: Pubkey,
    pub deposited: u64,
}

#[event]
pub struct MembersLocked {
    pub project: Pubkey,
    pub pool: u64,
}

#[event]
pub struct TaskSaved {
    pub project: Pubkey,
    pub task: Pubkey,
    pub index: u32,
    pub assignee: Pubkey,
    pub points: u16,
    pub content_hash: [u8; 32],
}

#[event]
pub struct TaskRemoved {
    pub project: Pubkey,
    pub task: Pubkey,
    pub index: u32,
}

#[event]
pub struct AgreementProposed {
    pub project: Pubkey,
    pub agreement_hash: [u8; 32],
    pub version: u32,
}

#[event]
pub struct AgreementSigned {
    pub project: Pubkey,
    pub member: Pubkey,
    pub agreement_hash: [u8; 32],
}

#[event]
pub struct ChangesRequested {
    pub project: Pubkey,
    pub member: Pubkey,
}

#[event]
pub struct ProjectStarted {
    pub project: Pubkey,
    pub agreement_hash: [u8; 32],
}

#[event]
pub struct TaskSubmitted {
    pub project: Pubkey,
    pub task: Pubkey,
    pub assignee: Pubkey,
    pub submission_hash: [u8; 32],
}

#[event]
pub struct TaskReviewed {
    pub project: Pubkey,
    pub task: Pubkey,
    pub reviewer: Pubkey,
    pub approved: bool,
    pub approvals: u8,
    /// Amount paid because this approval completed the task (0 otherwise)
    pub refunded: u64,
}

#[event]
pub struct CleanupStarted {
    pub project: Pubkey,
    pub cleanup_ends_at: i64,
}

#[event]
pub struct TaskTakenOver {
    pub project: Pubkey,
    pub task: Pubkey,
    pub from: Pubkey,
    pub to: Pubkey,
}

#[event]
pub struct ProjectSettled {
    pub project: Pubkey,
    pub settlement_pool: u64,
    pub recipients: u8,
    pub settle_all: bool,
}

#[event]
pub struct SettlementClaimed {
    pub project: Pubkey,
    pub member: Pubkey,
    pub amount: u64,
}

#[event]
pub struct ProjectCancelled {
    pub project: Pubkey,
    /// Total deposits to return (in Recruiting, fixed to the actual deposits at cancel time)
    pub pool: u64,
}

#[event]
pub struct DepositWithdrawn {
    pub project: Pubkey,
    pub member: Pubkey,
    pub amount: u64,
}
