// ★ 공유 파일. docs/INTERFACE.md "계정"과 1:1.
// 필드 순서·크기를 바꾸면 devnet의 기존 계정을 읽을 수 없다 → PR에 `state-breaking` 표기.

use anchor_lang::prelude::*;

use crate::constants::*;

#[account]
#[derive(InitSpace)]
pub struct Project {
    pub leader: Pubkey,
    pub project_id: u64,
    #[max_len(NAME_MAX_LEN)]
    pub name: String,
    /// 1인 보증금
    pub deposit_lamports: u64,
    /// Unix 초
    pub deadline: i64,
    pub status: ProjectStatus,
    /// 생성된 태스크 수 = 다음 task index
    pub task_count: u32,
    /// 모든 태스크가 승인된 멤버 수
    pub completed_members: u8,
    /// settle_project 시점의 미환급 보증금 합계
    pub settlement_pool: u64,
    /// claim_settlement를 마친 완료자 수 (마지막 수령자에게 나머지 지급용)
    pub claimed_completers: u8,
    /// [0]은 팀장
    #[max_len(MAX_MEMBERS)]
    pub members: Vec<MemberInfo>,
    pub created_at: i64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq, InitSpace, Debug)]
pub struct MemberInfo {
    pub wallet: Pubkey,
    pub deposited: u64,
    /// 태스크 승인으로 돌려받은 누적액
    pub refunded: u64,
    pub task_count: u16,
    pub approved_count: u16,
    /// claim_settlement 완료 여부
    pub settled: bool,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum ProjectStatus {
    Recruiting,
    Planning,
    Active,
    Settled,
}

#[account]
#[derive(InitSpace)]
pub struct Task {
    pub project: Pubkey,
    pub index: u32,
    pub assignee: Pubkey,
    #[max_len(TITLE_MAX_LEN)]
    pub title: String,
    /// 제출 전 ""
    #[max_len(URI_MAX_LEN)]
    pub submission_uri: String,
    pub status: TaskStatus,
    pub reject_count: u8,
    /// 0 = 미제출
    pub submitted_at: i64,
    /// 0 = 미검토
    pub reviewed_at: i64,
    /// 승인 시 지급된 환급액
    pub refunded: u64,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum TaskStatus {
    Todo,
    InReview,
    Approved,
}

// ---------- 내부 헬퍼 (A·B 공용). 시그니처는 anchor/CLAUDE.md "모듈 간 내부 계약"에 고정 ----------

impl Project {
    /// 멤버 목록에서 지갑의 위치
    pub fn member_index(&self, wallet: &Pubkey) -> Option<usize> {
        self.members.iter().position(|m| &m.wallet == wallet)
    }

    pub fn is_leader(&self, wallet: &Pubkey) -> bool {
        &self.leader == wallet
    }

    /// `members[idx]`의 다음 태스크 승인 시 환급액.
    /// 마지막 승인이면 `deposited - refunded` 전부, 아니면 `deposited / task_count`.
    pub fn next_refund(&self, idx: usize) -> u64 {
        let m = &self.members[idx];
        if m.task_count == 0 {
            return 0;
        }
        if m.approved_count + 1 >= m.task_count {
            m.deposited - m.refunded
        } else {
            m.deposited / u64::from(m.task_count)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn project_with(deposited: u64, task_count: u16, approved: u16, refunded: u64) -> Project {
        Project {
            leader: Pubkey::default(),
            project_id: 0,
            name: String::new(),
            deposit_lamports: deposited,
            deadline: 0,
            status: ProjectStatus::Active,
            task_count: 0,
            completed_members: 0,
            settlement_pool: 0,
            claimed_completers: 0,
            members: vec![MemberInfo {
                wallet: Pubkey::default(),
                deposited,
                refunded,
                task_count,
                approved_count: approved,
                settled: false,
            }],
            created_at: 0,
            bump: 0,
        }
    }

    #[test]
    fn next_refund_splits_evenly_and_last_takes_remainder() {
        // 10 lamports / 3 태스크 → 3, 3, 4
        assert_eq!(project_with(10, 3, 0, 0).next_refund(0), 3);
        assert_eq!(project_with(10, 3, 1, 3).next_refund(0), 3);
        assert_eq!(project_with(10, 3, 2, 6).next_refund(0), 4);
    }
}
