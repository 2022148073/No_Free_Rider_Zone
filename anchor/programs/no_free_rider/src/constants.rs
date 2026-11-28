// ★ 공유 파일. docs/INTERFACE.md "상수"와 1:1.

pub const PROJECT_SEED: &[u8] = b"project";
pub const TASK_SEED: &[u8] = b"task";

/// 팀 인원 (팀장 포함). 프런트 S3의 Team size 2–6과 같다
pub const MIN_MEMBERS: usize = 2;
pub const MAX_MEMBERS: usize = 6;
/// 프로젝트당 생성 가능한 태스크 수 (삭제 포함 누적 index 상한)
pub const MAX_TASKS: u32 = 32;
/// 합의서의 포인트 합계
pub const TOTAL_POINTS: u16 = 100;
/// 1인 보증금 하한 (0.01 SOL)
pub const MIN_DEPOSIT_LAMPORTS: u64 = 10_000_000;
/// 정리 기간 상한 (30일). 데모를 위해 하한은 1초
pub const MAX_CLEANUP_PERIOD_SECS: i64 = 30 * 24 * 60 * 60;
