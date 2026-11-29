// ★ Shared file. Matches docs/INTERFACE.md "Constants".

pub const PROJECT_SEED: &[u8] = b"project";
pub const TASK_SEED: &[u8] = b"task";

/// Team size (including the leader). Same as the Team size 2–6 on S3
pub const MIN_MEMBERS: usize = 2;
pub const MAX_MEMBERS: usize = 6;
/// Tasks that can be created per project (cumulative index limit, including removed ones)
pub const MAX_TASKS: u32 = 32;
/// Total points of an agreement
pub const TOTAL_POINTS: u16 = 100;
/// Minimum deposit per person (0.01 SOL)
pub const MIN_DEPOSIT_LAMPORTS: u64 = 10_000_000;
/// Maximum cleanup period (30 days). The minimum is 1 second for demos
pub const MAX_CLEANUP_PERIOD_SECS: i64 = 30 * 24 * 60 * 60;
