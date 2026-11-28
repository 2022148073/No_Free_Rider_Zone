// LiteSVM 시나리오 테스트. 소유자: B (A는 자기 기능 테스트를 별도 파일로 추가)
// litesvm dev-dependency는 아직 없다 (Cargo.toml 주석 참고). 작성할 때 A와 함께 추가·Cargo.lock 커밋.
// 실행 전 `../scripts/build-program.sh`로 target/deploy/no_free_rider.so를 만든다.
// 참고: `anchor init --test-template rust` 로 만든 예제 프로젝트의 tests/ 구조.

#[test]
#[ignore = "담당: B — happy path: 생성 → 참여 → lock → 태스크 배분 → start → 제출 → 승인 환급"]
fn happy_path_refunds_on_approval() {
    todo!()
}

#[test]
#[ignore = "담당: B — 미완료자 보증금이 완료자에게 분배되는지"]
fn free_rider_deposit_goes_to_completers() {
    todo!()
}

#[test]
#[ignore = "담당: B — 셀프 승인, 다른 지갑으로 환급, 중복 claim 거부"]
fn rejects_unauthorized_actions() {
    todo!()
}
