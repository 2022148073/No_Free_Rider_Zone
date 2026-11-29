// ★ Shared file. Matches docs/INTERFACE.md "Accounts".
// Changing field order or size makes existing devnet accounts unreadable → mark the PR `state-breaking`.

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::logic;

/// Project = deposit vault. Deposited lamports accumulate in this PDA account (rent-exempt minimum + unpaid deposits)
#[account]
#[derive(InitSpace)]
pub struct Project {
    pub leader: Pubkey,
    /// id chosen by the creator (also the project key in the off-chain DB)
    pub project_id: u64,
    /// sha256 of the off-chain project info (name, description, ...)
    pub meta_hash: [u8; 32],
    /// Deposit per person
    pub deposit_lamports: u64,
    pub team_size: u8,
    pub status: ProjectStatus,
    pub created_at: i64,
    /// Joining (depositing) is allowed until this time
    pub deposit_deadline: i64,
    /// Work deadline. After it, end_work_period starts the cleanup period
    pub deadline: i64,
    /// Cleanup period length (seconds)
    pub cleanup_period: i64,
    /// End of the cleanup period (set when entering Cleanup)
    pub cleanup_ends_at: i64,
    /// Locked deposit pool = deposit per person × members (fixed at lock_members)
    pub pool: u64,
    /// Total paid out of the vault so far (task refunds + settlement). Always ≤ pool
    pub paid_out: u64,
    /// Next task index (never decreases on removal)
    pub task_count: u32,
    /// Number of tasks not removed
    pub live_tasks: u32,
    /// Total points of live tasks (must be 100 when the agreement is proposed)
    pub total_points: u16,
    /// Agreement hash to sign (recorded by propose_agreement, checked by sign_agreement)
    pub agreement_hash: [u8; 32],
    /// Incremented each time the agreement is proposed again
    pub agreement_version: u32,
    /// Amount left at settle_project (unfinished task shares + division remainders)
    pub settlement_pool: u64,
    /// Number of settlement recipients (completers, or everyone if none)
    pub recipients: u8,
    /// Whether it is split among everyone because nobody completed
    pub settle_all: bool,
    pub claimed_recipients: u8,
    pub settlement_paid: u64,
    #[max_len(MAX_MEMBERS)]
    pub members: Vec<MemberInfo>,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace, Debug)]
pub struct MemberInfo {
    pub wallet: Pubkey,
    pub deposited: u64,
    /// Points originally assigned (fixed once the agreement is signed)
    pub points: u16,
    pub task_count: u16,
    /// Points of the originally assigned tasks the member finished personally
    pub done_points: u16,
    /// Amount received from approved tasks (including takeover rewards)
    pub refunded: u64,
    pub signed: bool,
    pub claimed: bool,
    /// Amount received through claim_settlement
    pub settlement: u64,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum ProjectStatus {
    Recruiting,
    Agreement,
    Signing,
    Active,
    Cleanup,
    Settled,
    /// Cancelled because a deadline passed before start. Depositors withdraw their own deposit with withdraw_deposit (appended last: compatible with existing accounts)
    Cancelled,
}

#[account]
#[derive(InitSpace)]
pub struct Task {
    pub project: Pubkey,
    pub index: u32,
    /// Current assignee (changes on takeover)
    pub assignee: Pubkey,
    /// Original assignee if taken over
    pub original_assignee: Option<Pubkey>,
    pub points: u16,
    /// sha256 of the off-chain task content (title, description, completion criteria, due date)
    pub content_hash: [u8; 32],
    pub status: TaskStatus,
    /// sha256 of the off-chain submission (link, note, file). 0 if not submitted
    pub submission_hash: [u8; 32],
    pub submitted_at: i64,
    /// Members who approved the current submission (members index bitmask). 0 after a rejection
    pub approvals: u8,
    pub reject_count: u8,
    /// Amount paid to the assignee on approval
    pub refunded: u64,
    pub done_at: i64,
    /// Who paid for the account (receives the rent back on remove_task)
    pub payer: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum TaskStatus {
    /// Not started, in progress or rejected (the app's ready/progress)
    Todo,
    InReview,
    Done,
}

impl Project {
    pub fn member_index(&self, wallet: &Pubkey) -> Option<usize> {
        self.members.iter().position(|m| &m.wallet == wallet)
    }

    pub fn now() -> Result<i64> {
        Ok(Clock::get()?.unix_timestamp)
    }

    /// Whether submitting and reviewing are open (before the deadline while active, before the cleanup end during cleanup)
    pub fn in_work_window(&self, now: i64) -> bool {
        match self.status {
            ProjectStatus::Active => now < self.deadline,
            ProjectStatus::Cleanup => now < self.cleanup_ends_at,
            _ => false,
        }
    }

    pub fn required_approvals(&self) -> u32 {
        logic::required_approvals(self.members.len())
    }
}
