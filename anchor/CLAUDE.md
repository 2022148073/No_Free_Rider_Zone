# anchor/ 지침

루트 `CLAUDE.md`와 `docs/INTERFACE.md`를 먼저 읽는다. 여기는 Solana 프로그램 영역에만 해당하는 규칙이다.

## 구조와 소유

프로그램은 `programs/no_free_rider` 하나다.

| 파일 | 내용 | 소유 |
|---|---|---|
| `src/lib.rs` | `declare_id!` + `#[program]` 디스패치만 | 공유 ★ |
| `src/constants.rs`, `state.rs`, `errors.rs`, `events.rs`, `instructions/mod.rs` | 인터페이스 | 공유 ★ |
| `src/vault.rs` | 보증금 입금·지급 (금고에서 나가는 유일한 경로) | A |
| `src/logic.rs` | 금액·승인 기준·정산 몫 계산 (순수 함수, 단위 테스트) | A |
| `src/instructions/project.rs` | create_project / join_project / lock_members | A |
| `src/instructions/agreement.rs` | create/update/remove_task, propose/sign_agreement, request_changes | B |
| `src/instructions/task.rs` | submit_task / review_task / take_over_task | B |
| `src/instructions/settle.rs` | end_work_period / settle_project / claim_settlement | A |
| `tests/` | LiteSVM 시나리오 | B (A는 자기 기능 테스트를 별도 파일로 추가) |
| `Anchor.toml`, `Cargo.toml`, `rust-toolchain.toml` | 툴체인·의존성 | A |

각 instruction 파일 안의 `#[derive(Accounts)]` 구조체(계정 목록)는 인터페이스다. 바꾸면 루트 §5 절차를 따른다.

## 모듈 간 내부 계약 (A ↔ B)

서로의 파일을 고치지 않고 협업하기 위해 아래 함수의 **시그니처를 고정**한다. 바꾸려면 A·B가 합의하고 같은 PR에서 함께 바꾼다.

| 함수 | 위치 (구현) | 호출하는 곳 |
|---|---|---|
| `vault::collect_deposit(from, project, system_program, lamports)` | vault.rs (A) | project.rs |
| `vault::pay_out(&mut project, to, lamports)` — `paid_out ≤ pool`, rent 보존 확인 | vault.rs (A) | task.rs (B), settle.rs |
| `logic::{required_approvals, task_value, settlement_share, is_completer, has_voted}` | logic.rs (A) | task.rs (B), settle.rs |
| `Project::member_index`, `Project::in_work_window`, `Project::now` | state.rs (공유) | 전체 |

> **검증 상태 (v0.2, 2026-11-29):** Anchor CLI 1.2.2 + Solana 4.1.2(platform-tools v1.57)로 `anchor build`(SBF + IDL) 성공, `cargo test --lib`(단위 4개)와 `cargo test --test scenario`(LiteSVM 시나리오 1개) 통과. devnet 배포는 아직 안 했다. 첫 빌드는 platform-tools 다운로드와 전체 컴파일로 20~30분 걸린다. 로컬 키페어와 `declare_id!`가 다르다는 경고는 배포 때 `anchor keys sync`로 정리한다.

## 코딩 규칙

- Anchor 1.x 스타일. `#[program]`, `#[derive(Accounts)]`, `#[account]` + `#[derive(InitSpace)]`. 계정 크기는 `8 + T::INIT_SPACE`로만 계산한다 (손으로 바이트 세지 않기).
- Anchor 1.0 이후 바뀐 점에 주의:
  - `CpiContext::new`의 첫 인자는 **프로그램 ID(Pubkey)**다. `system_program.to_account_info()`를 넘기지 않는다.
  - 같은 mutable 계정을 두 번 넘기면 기본적으로 에러다.
  - `#[access_control(a(&ctx), b(&ctx))]`는 쉼표로 구분한다.
- 검증은 가능하면 계정 제약(`has_one`, `address`, `constraint = ... @ NfrError::X`)으로, 안 되면 핸들러 첫머리에서 `require!(cond, NfrError::X)`로 한다. 에러는 `NfrError`에 있는 것만 쓰고, 새 에러는 §5 절차로 **맨 아래에** 추가한다.
- 문자열은 `.len()`(바이트)로 상한을 검사한다. 빈 문자열은 `EmptyString`.
- 금액 산술은 `checked_add`/`checked_sub` + `ok_or(NfrError::MathOverflow)`. `overflow-checks = true`에 기대지 않는다.
- 시각은 `Clock::get()?.unix_timestamp`. 마감 비교는 `now < project.deadline`이면 "마감 전".
- Project에서 lamports를 내보내는 코드는 `vault::pay_out` 외에 쓰지 않는다.
- 상태를 바꾸는 instruction은 끝에서 `emit!`으로 `events.rs`의 이벤트를 하나 남긴다.
- 단위 테스트는 같은 파일 하단 `#[cfg(test)] mod tests`에 둔다 (파일 소유권 유지). 순수 계산 로직은 단위 테스트, 계정이 얽힌 흐름은 `tests/` LiteSVM.

## 빌드·테스트

```bash
cargo check -p no_free_rider               # 빠른 타입 체크
cargo test -p no_free_rider --lib          # 단위 테스트 (CI)
../scripts/build-program.sh                # anchor build → target/deploy/no_free_rider.so, IDL을 frontend로 복사
cargo test -p no_free_rider --test scenario # LiteSVM 시나리오 (.so 빌드 후)
```

- `anchor build`가 만든 `target/idl/no_free_rider.json`, `target/types/no_free_rider.ts`가 프런트의 실제 타입 근거다. 인터페이스를 바꾼 PR은 `build-program.sh`로 `frontend/src/lib/solana/idl/`을 갱신해 함께 커밋한다.
- `anchor test`/`anchor localnet`은 Anchor 1.x부터 기본으로 Surfpool을 쓴다. 쓰려면 Surfpool 설치가 필요하고, 기존 검증기를 쓰려면 `--validator legacy`.
- 처음 `anchor build`가 툴체인 문제로 실패하면 A가 `rust-toolchain.toml`과 `Cargo.lock`을 맞춰 커밋한다. 다른 사람은 lockfile을 커밋하지 않는다.

## 배포 (devnet)

- **D만**, `main` 기준으로 `../scripts/deploy-devnet.sh`.
- 첫 배포 때 D가 프로그램 키페어를 만들고 `anchor keys sync`로 `lib.rs`의 `declare_id!`와 `Anchor.toml`을 갱신하는 PR을 올린다. 키페어 파일(`target/deploy/no_free_rider-keypair.json`)은 커밋하지 않고 D가 따로 보관한다.
- 업그레이드 권한은 D의 지갑이다. 같은 프로그램 ID로 재배포(업그레이드)한다.
- `state-breaking` 변경이 머지되면 기존 devnet 계정은 읽을 수 없다. 프로그램 ID는 유지하고 데모용 프로젝트를 새로 만든다. 팀 채널에 공지한다.
