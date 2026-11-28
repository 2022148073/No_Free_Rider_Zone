// 금액·검토 기준 계산 (순수 함수). frontend/src/lib/app/rules.ts와 같은 규칙.
// 계정과 무관하게 호스트에서 단위 테스트한다 (`cargo test --lib`).

/// 승인 기준 = 담당자를 뺀 인원의 2/3 이상, 최소 1명 (4명 팀 → 3명 중 2명)
pub fn required_approvals(member_count: usize) -> u32 {
    let others = member_count.saturating_sub(1) as u32;
    ((others * 2).div_ceil(3)).max(1)
}

/// 태스크 금액 = 풀 × 포인트 / 100 (내림). 나머지는 정산 풀로 간다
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

/// 자기 태스크를 모두 직접 끝낸 멤버 (정산 분배 대상)
pub fn is_completer(points: u16, done_points: u16) -> bool {
    points > 0 && done_points == points
}

/// 정산금 몫. 마지막 수령자가 나눗셈 나머지까지 받아 합계가 settlement_pool과 같다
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

#[cfg(test)]
mod tests {
    use super::*;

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
        let pool = 40_000_000_001u64; // 나누어떨어지지 않는 풀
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
