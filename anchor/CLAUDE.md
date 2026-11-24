# anchor/ 지침

루트 `CLAUDE.md`와 `docs/INTERFACE.md`를 먼저 읽는다. 여기는 Solana 프로그램 영역에만 해당하는 규칙이다.

## 구조와 소유

프로그램은 `programs/no_free_rider` 하나다.

| 파일 | 내용 | 소유 |
|---|---|---|
| `src/lib.rs` | `declare_id!` + `#[program]` 디스패치만 | 공유 ★ |
| `src/constants.rs`, `state.rs`, `errors.rs`, `events.rs`, `instructions/mod.rs` | 인터페이스 | 공유 ★ |
| `src/vault.rs` | 보증금 입금·지급 헬퍼 | A |
| `src/instructions/project.rs` | create / join / lock_members / start | A |
| `src/instructions/settle.rs` | settle_project / claim_settlement | A |
| `src/instructions/task.rs` | create_task / submit_task / review_task | B |
| `tests/` | LiteSVM 시나리오 | B (A는 자기 기능 테스트를 별도 파일로 추가) |
| `Anchor.toml`, `Cargo.toml`, `rust-toolchain.toml` | 툴체인·의존성 | A |

각 instruction 파일 안의 `#[derive(Accounts)]` 구조체(계정 목록)는 인터페이스다. 바꾸면 루트 §5 절차를 따른다.

## 모듈 간 내부 계약 (A ↔ B)

서로의 파일을 고치지 않고 협업하기 위해 아래 함수의 **시그니처를 고정**한다. 바꾸려면 A·B가 합의하고 같은 PR에서 함께 바꾼다.

| 함수 | 위치 (구현) | 호출하는 곳 |
|---|---|---|
| `vault::collect_deposit(from, project, system_program, lamports)` | vault.rs (A) | project.rs |
| `vault::pay_out(project, to, lamports)` | vault.rs (A) | task.rs (B), settle.rs |
| `Project::member_index(&Pubkey) -> Option<usize>` | state.rs (공유, 구현됨) | 전체 |
| `Project::is_leader(&Pubkey) -> bool` | state.rs (공유, 구현됨) | 전체 |
| `Project::next_refund(idx) -> u64` | state.rs (공유, 구현됨) | task.rs (B) |

> **주의:** 뼈대 Rust 코드는 빌드로 검증하지 않았다 (작성 환경에 Anchor·Solana 툴체인이 없었음). A가 첫날 `anchor build`로 컴파일을 확인하고, 깨지는 곳은 §5 절차 없이 바로 고친다 (인터페이스 의미를 바꾸지 않는 한).

아직 구현되지 않은 함수는 `todo!("담당: ...")`로 남아 있다. 의존하는 쪽은 상대가 구현할 때까지 테스트에서 해당 경로를 피하거나, 먼저 구현해 달라고 요청한다. **첫날 A는 `vault.rs`부터 구현한다** (B의 `review_task`가 의존).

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
cargo test -p no_free_rider --test '*'     # LiteSVM 시나리오 (.so 빌드 후)
```

- `anchor build`가 만든 `target/idl/no_free_rider.json`, `target/types/no_free_rider.ts`가 프런트의 실제 타입 근거다. 인터페이스를 바꾼 PR은 `build-program.sh`로 `frontend/src/lib/solana/idl/`을 갱신해 함께 커밋한다.
- `anchor test`/`anchor localnet`은 Anchor 1.x부터 기본으로 Surfpool을 쓴다. 쓰려면 Surfpool 설치가 필요하고, 기존 검증기를 쓰려면 `--validator legacy`.
- 처음 `anchor build`가 툴체인 문제로 실패하면 A가 `rust-toolchain.toml`과 `Cargo.lock`을 맞춰 커밋한다. 다른 사람은 lockfile을 커밋하지 않는다.

## 배포 (devnet)

- **D만**, `main` 기준으로 `../scripts/deploy-devnet.sh`.
- 첫 배포 때 D가 프로그램 키페어를 만들고 `anchor keys sync`로 `lib.rs`의 `declare_id!`와 `Anchor.toml`을 갱신하는 PR을 올린다. 키페어 파일(`target/deploy/no_free_rider-keypair.json`)은 커밋하지 않고 D가 따로 보관한다.
- 업그레이드 권한은 D의 지갑이다. 같은 프로그램 ID로 재배포(업그레이드)한다.
- `state-breaking` 변경이 머지되면 기존 devnet 계정은 읽을 수 없다. 프로그램 ID는 유지하고 데모용 프로젝트를 새로 만든다. 팀 채널에 공지한다.
