// Amount and review-threshold math (pure functions). Same rules as frontend/src/lib/app/rules.ts.
// Unit tested on the host, independent of accounts (`cargo test --lib`).

/// Approval threshold = 2/3 of the members other than the assignee, at least 1 (4-person team → 2 of 3)
pub fn required_approvals(member_count: usize) -> u32 {
    let others = member_count.saturating_sub(1) as u32;
    ((others * 2).div_ceil(3)).max(1)
}

/// Task value = pool × points / 100 (floor). The remainder goes to the settlement pool
pub fn task_value(pool: u64, points: u16, total_points: u16) -> Option<u64> {
    if total_points == 0 {
        return None;
    }
    let v = (pool as u128).checked_mul(points as u128)? / total_points as u128;
    u64::try_from(v).ok()
}

pub fn approval_count(mask: u8) -> u32 {
    mask.count_ones()
}

pub fn has_voted(mask: u8, member_index: usize) -> bool {
    member_index < 8 && mask & (1u8 << member_index) != 0
}

/// A member who finished all their own tasks themselves (settlement recipient)
pub fn is_completer(points: u16, done_points: u16) -> bool {
    points > 0 && done_points == points
}

/// Settlement share. The last claimant also gets the division remainder, so the total equals settlement_pool
pub fn settlement_share(settlement_pool: u64, recipients: u8, claimed_recipients: u8, settlement_paid: u64) -> Option<u64> {
    if recipients == 0 || claimed_recipients >= recipients {
        return None;
    }
    if claimed_recipients + 1 == recipients {
        settlement_pool.checked_sub(settlement_paid)
    } else {
        Some(settlement_pool / recipients as u64)
    }
}

/// Cancel conditions (only before start):
/// - Recruiting and short of members after the deposit deadline (now > deposit_deadline; deposits are allowed while now <= deposit_deadline)
/// - The work deadline passed in Recruiting, Agreement or Signing (team full but members not locked or agreement not finished)
pub fn can_cancel(pre_start: bool, recruiting: bool, members: usize, team_size: u8, now: i64, deposit_deadline: i64, deadline: i64) -> bool {
    pre_start && ((recruiting && members < team_size as usize && now > deposit_deadline) || now >= deadline)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn cancel_only_before_start_after_deadlines() {
        // Short of members: not before the deposit deadline, allowed after
        assert!(!can_cancel(true, true, 1, 3, 100, 100, 500));
        assert!(can_cancel(true, true, 1, 3, 101, 100, 500));
        // Full but still recruiting: not before the work deadline, allowed after (the leader never locked)
        assert!(!can_cancel(true, true, 3, 3, 200, 100, 500));
        assert!(can_cancel(true, true, 3, 3, 500, 100, 500));
        // Agreement and Signing: only after the work deadline
        assert!(!can_cancel(true, false, 3, 3, 499, 100, 500));
        assert!(can_cancel(true, false, 3, 3, 500, 100, 500));
        // Never after start (Active or later)
        assert!(!can_cancel(false, false, 3, 3, 10_000, 100, 500));
    }

    #[test]
    fn approvals_need_two_thirds_of_others() {
        assert_eq!(required_approvals(2), 1);
        assert_eq!(required_approvals(3), 2);
        assert_eq!(required_approvals(4), 2);
        assert_eq!(required_approvals(5), 3);
        assert_eq!(required_approvals(6), 4);
    }

    #[test]
    fn task_values_never_exceed_pool_and_remainder_goes_to_settlement() {
        let pool = 40_000_000_001u64; // a pool that does not divide evenly
        let points = [34u16, 33, 33];
        let paid: u64 = points.iter().map(|&p| task_value(pool, p, 100).unwrap()).sum();
        assert!(paid <= pool);
        assert!(pool - paid < points.len() as u64);
        assert_eq!(task_value(40_000_000, 25, 100), Some(10_000_000));
        assert_eq!(task_value(u64::MAX, 100, 100), Some(u64::MAX));
        assert_eq!(task_value(1, 1, 0), None);
    }

    #[test]
    fn settlement_shares_sum_to_pool() {
        let pool = 10_000_001u64;
        let recipients = 3u8;
        let mut paid = 0u64;
        for claimed in 0..recipients {
            let s = settlement_share(pool, recipients, claimed, paid).unwrap();
            paid += s;
        }
        assert_eq!(paid, pool);
        assert_eq!(settlement_share(pool, recipients, recipients, paid), None);
        assert_eq!(settlement_share(pool, 0, 0, 0), None);
    }

    #[test]
    fn vote_mask_and_completion() {
        let mask = 0b0000_0101;
        assert!(has_voted(mask, 0) && has_voted(mask, 2) && !has_voted(mask, 1));
        assert_eq!(approval_count(mask), 2);
        assert!(is_completer(25, 25) && !is_completer(25, 0) && !is_completer(0, 0));
    }
}
