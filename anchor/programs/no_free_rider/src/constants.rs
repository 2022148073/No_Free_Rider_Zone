// ★ 공유 파일. docs/INTERFACE.md "상수"와 1:1.

pub const PROJECT_SEED: &[u8] = b"project";
pub const TASK_SEED: &[u8] = b"task";

/// 팀장 포함 최대 인원
pub const MAX_MEMBERS: usize = 8;
/// lock_members에 필요한 최소 인원
pub const MIN_MEMBERS: usize = 2;
/// 프로젝트당 최대 태스크 수
pub const MAX_TASKS: u32 = 64;
/// 1인 보증금 하한 (0.01 SOL)
pub const MIN_DEPOSIT_LAMPORTS: u64 = 10_000_000;

/// 문자열 상한 (바이트)
pub const NAME_MAX_LEN: usize = 64;
pub const TITLE_MAX_LEN: usize = 96;
pub const URI_MAX_LEN: usize = 200;
