// ★ 공유 파일. docs/INTERFACE.md "계정"과 1:1.
// 필드 순서·크기를 바꾸면 devnet의 기존 계정을 읽을 수 없다 → PR에 `state-breaking` 표기.

use anchor_lang::prelude::*;

use crate::constants::*;
use crate::logic;

/// 프로젝트 = 보증금 금고. 예치된 lamports는 이 PDA 계정에 쌓인다 (rent-exempt 최소액 + 미지급 보증금)
#[account]
#[derive(InitSpace)]
pub struct Project {
    pub leader: Pubkey,
    /// 생성자가 고르는 id (오프체인 DB의 프로젝트 키로도 쓴다)
    pub project_id: u64,
    /// 오프체인 프로젝트 정보(이름·설명 등)의 sha256
    pub meta_hash: [u8; 32],
    /// 1인 보증금
    pub deposit_lamports: u64,
    pub team_size: u8,
    pub status: ProjectStatus,
    pub created_at: i64,
    /// 이 시각까지 참여(입금) 가능
    pub deposit_deadline: i64,
    /// 작업 마감. 이후 end_work_period로 정리 기간 시작
    pub deadline: i64,
    /// 정리 기간 길이 (초)
    pub cleanup_period: i64,
    /// 정리 기간 종료 시각 (Cleanup 진입 시 설정)
    pub cleanup_ends_at: i64,
    /// 확정된 보증금 풀 = 1인 보증금 × 인원 (lock_members 시점에 고정)
    pub pool: u64,
    /// 지금까지 금고에서 나간 금액 (태스크 환급 + 정산금). 항상 pool 이하
    pub paid_out: u64,
    /// 다음 태스크 index (삭제해도 줄지 않는다)
    pub task_count: u32,
    /// 삭제되지 않은 태스크 수
    pub live_tasks: u32,
    /// 살아 있는 태스크 포인트 합계 (합의서 확정 시 100이어야 함)
    pub total_points: u16,
    /// 서명 대상 합의서 해시 (propose_agreement에서 기록, sign_agreement에서 일치 확인)
    pub agreement_hash: [u8; 32],
    /// 합의서를 다시 제안할 때마다 1 증가
    pub agreement_version: u32,
    /// settle_project 시점의 남은 금액 (미완료 태스크 몫 + 나눗셈 나머지)
    pub settlement_pool: u64,
    /// 정산금을 받을 인원 (완료자 수, 완료자가 없으면 전원)
    pub recipients: u8,
    /// 완료자가 없어 전원에게 나누는지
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
    /// 원래 배정받은 포인트 (합의서 확정 후 고정)
    pub points: u16,
    pub task_count: u16,
    /// 원래 배정받은 태스크 중 본인이 끝낸 포인트
    pub done_points: u16,
    /// 승인된 태스크로 받은 금액 (인수 보상 포함)
    pub refunded: u64,
    pub signed: bool,
    pub claimed: bool,
    /// claim_settlement로 받은 금액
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
    /// 시작 전에 마감 조건이 지나 취소됨. 예치자가 withdraw_deposit으로 자기 보증금을 돌려받는다 (맨 뒤에 추가: 기존 계정 호환)
    Cancelled,
}

#[account]
#[derive(InitSpace)]
pub struct Task {
    pub project: Pubkey,
    pub index: u32,
    /// 현재 담당자 (인수되면 바뀐다)
    pub assignee: Pubkey,
    /// 인수된 경우 원래 담당자
    pub original_assignee: Option<Pubkey>,
    pub points: u16,
    /// 오프체인 태스크 내용(제목·설명·완료 기준·마감일)의 sha256
    pub content_hash: [u8; 32],
    pub status: TaskStatus,
    /// 오프체인 제출물(링크·메모·파일)의 sha256. 미제출이면 0
    pub submission_hash: [u8; 32],
    pub submitted_at: i64,
    /// 현재 제출에 승인한 멤버 (members index 비트마스크). 반려되면 0
    pub approvals: u8,
    pub reject_count: u8,
    /// 승인 시 담당자에게 지급된 금액
    pub refunded: u64,
    pub done_at: i64,
    /// 계정 생성 비용을 낸 사람 (remove_task 시 rent 반환 대상)
    pub payer: Pubkey,
    pub bump: u8,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, InitSpace, Debug)]
pub enum TaskStatus {
    /// 시작 전·진행 중·반려됨 (프런트의 ready/progress)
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

    /// 제출·검토가 가능한 시간인지 (진행 중이면 마감 전, 정리 기간이면 정리 종료 전)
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
