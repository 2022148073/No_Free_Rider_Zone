# No Free Rider Zone — 팀 공통 지침

> 팀 프로젝트 무임승차를 막는 웹 애플리케이션. 팀원이 보증금을 걸고, 맡은 태스크가 승인될 때마다 보증금을 돌려받는다.
> Solana(devnet) + Anchor 프로그램 + Next.js 프런트.
> **마감: 2026-11-29(일) <TODO: 정확한 시각>. 팀 내부 목표: 11-29 18:00 KST 제출 완료.**

이 파일은 4명이 동시에 개발하면서 충돌하지 않기 위한 규칙이다. 사람이든 Claude든 작업 전에 반드시 읽는다.
하위 영역별 상세 규칙은 `anchor/CLAUDE.md`, `frontend/CLAUDE.md`에 있다.

---

## 1. 핵심 개념 (모든 결정의 기준)

- **보증금은 오직 "승인된 태스크"를 통해서만 본인에게 돌아간다.** 승인 없이 보증금을 빼는 경로를 만드는 코드는 머지하지 않는다.
- 프로젝트마다 `Project` 계정(PDA) 하나가 **보증금 금고 역할**을 한다. 별도 vault 계정은 없다.
- 팀장이 프로젝트를 태스크로 나눠 **모든 팀원에게 같은 개수로** 배분한다. 개수가 다르면 프로젝트를 시작할 수 없다.
- 태스크 1개 승인 = `내 보증금 / 내 태스크 수` 환급. 마지막 태스크 승인 때 나머지(반올림 잔액)까지 전부 환급된다.
- 마감이 지나면 환급되지 못한 보증금은 **모든 태스크를 끝낸 팀원에게 균등 분배**된다. 이것이 무임승차에 대한 벌칙이다.

상태 흐름: `Recruiting(모집·입금) → Planning(태스크 배분) → Active(제출·검토) → Settled(정산)`

자세한 구조와 흐름: [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
프로그램 instruction/계정/이벤트 명세 (**단일 진실 공급원**): [`docs/INTERFACE.md`](docs/INTERFACE.md)

## 2. 폴더 구조

```
No_Free_Rider_Zone/
├── CLAUDE.md                     # 이 파일 (공유, 변경 시 팀 공지)
├── README.md                     # 제출용 README (D 담당, 마지막 날 완성)
├── docs/
│   ├── ARCHITECTURE.md           # 구조·흐름·보안 모델
│   ├── INTERFACE.md              # ★ 프로그램 ↔ 프런트 계약. 변경 절차 §5 참고
│   └── DECISIONS.md              # 설계 결정 로그 (append-only)
├── anchor/                       # Anchor 워크스페이스 (anchor-lang 1.2.x)
│   ├── CLAUDE.md
│   ├── Anchor.toml               # (A)
│   ├── Cargo.toml                # workspace (A)
│   └── programs/no_free_rider/
│       ├── src/
│       │   ├── lib.rs            # ★ declare_id + #[program] 디스패치 (공유)
│       │   ├── constants.rs      # ★ 시드·상한값 (공유)
│       │   ├── state.rs          # ★ Project/Task 계정 구조체 (공유)
│       │   ├── errors.rs         # ★ 에러 코드 (공유)
│       │   ├── events.rs         # ★ 이벤트 (공유)
│       │   ├── vault.rs          # 보증금 입금·지급 헬퍼             (A)
│       │   └── instructions/
│       │       ├── mod.rs        # ★ (공유)
│       │       ├── project.rs    # 생성·참여·멤버 확정·시작        (A)
│       │       ├── settle.rs     # 마감 정산·정산금 수령            (A)
│       │       └── task.rs       # 태스크 생성·제출·검토           (B)
│       └── tests/                # LiteSVM 시나리오 테스트           (B, A는 자기 기능 테스트 추가)
├── frontend/                     # Next.js 16 (App Router) + Tailwind 4
│   ├── CLAUDE.md
│   └── src/
│       ├── app/                  # 라우트. page.tsx는 화면 컴포넌트를 import만 한다
│       ├── components/
│       │   ├── screens/          # S1~S16 화면 하나당 파일 하나 (S01~S06: C, S07~S16: D)
│       │   ├── shell/            # 사이드바·상단 바               (C)
│       │   ├── ui/               # Dialog·아이콘·배지·공용 클래스 (C)
│       │   ├── project/          # 단계 게이트·팀 현황            (D)
│       │   └── task/             # 칸반 보드·태스크 편집          (D)
│       ├── lib/app/              # 화면 목업: 타입·규칙·저장소 (C). 현재 화면은 여기만 import
│       └── lib/solana/           # ★ 실연결용 체인 접근 계층 (C, 아직 미사용)
│           ├── types.ts          # ★ INTERFACE.md와 1:1 (공유)
│           ├── config.ts         # 클러스터·RPC·프로그램 ID
│           ├── wallet.tsx        # Wallet Adapter Provider + useNfrz()
│           ├── program.ts        # 실제 Anchor 클라이언트 구현
│           ├── mock.ts           # ★ 목업 구현 (프로그램 배포 전 개발용)
│           └── idl/              # anchor build 산출물 복사본 (scripts/sync-idl.sh)
└── scripts/                      # 빌드·배포 스크립트
```

## 3. 역할 분담 (파일 소유권)

| 역할 | 담당 영역 | 소유 파일 |
|---|---|---|
| **A — Program Core** | 프로젝트·보증금·정산, 툴체인 | `anchor/{Anchor.toml,Cargo.toml,rust-toolchain.toml}`, `src/vault.rs`, `src/instructions/{project,settle}.rs`, `scripts/{build-program,sync-idl}.sh` |
| **B — Program Task & Test** | 태스크 생명주기, 테스트 | `src/instructions/task.rs`, `programs/no_free_rider/tests/**` |
| **C — Frontend Core** | 지갑, 체인·목업 계층, S1~S6 (연결·프로젝트·초대·대기실·업무 스타일) | `frontend/src/lib/{app,solana}/**`, `components/screens/S01~S06`, `components/{shell,ui}/**`, `frontend/package.json` |
| **D — Frontend Experience & Delivery** | S7~S16 (합의서·AI 초안·서명·보드·제출·검토·정리·정산·보고서), 디자인, 배포, README, 데모 | `components/screens/S07~S16`, `components/{project,task}/**`, `globals.css`의 `@theme` 토큰, `public/**`, `scripts/deploy-devnet.sh`, `README.md` |

> 화면별 경로와 상세 소유는 `frontend/CLAUDE.md` "화면과 경로"·"구조와 소유" 표를 따른다.

**규칙**
- 남의 소유 파일은 수정하지 않는다. 필요하면 소유자에게 요청하거나, PR에 소유자를 리뷰어로 지정한다.
- **공유 파일**(★ 표시 + `CLAUDE.md`, `Cargo.lock`, `pnpm-lock.yaml`)은 §5 절차를 따른다.
- 의존성 추가는 해당 영역 소유자만. Rust crate 추가는 A, 프런트 패키지 추가는 C가 머지한다 (lockfile 충돌 방지).

## 4. 브랜치·커밋·PR

**Trunk 기반 + 짧은 feature 브랜치.** 개발 기간이 6일이라 `develop` 브랜치는 두지 않는다.

- `main`: 항상 빌드·테스트 통과 상태. devnet 배포는 `main`에서만. 직접 push 금지.
- 브랜치 이름: `<type>/<area>-<짧은-설명>`
  - type: `feat` `fix` `refactor` `test` `docs` `chore`
  - area: `program` `fe` `design` `infra` `docs`
  - 예: `feat/program-review-task`, `feat/fe-task-board`, `fix/program-refund-rounding`
- 브랜치 수명은 **하루 이내**. 크면 쪼갠다. 작업 시작 전과 PR 전에 `git pull --rebase origin main`.
- 커밋 메시지: Conventional Commits. `feat(program): add review_task payout`
- PR
  - **Squash merge**만 사용. PR 제목이 곧 main의 커밋 메시지.
  - 모든 PR: **CI 통과 + 팀원 아무나 1명 승인 → 작성자가 머지.** 별도 승인권자는 없다. 브랜치·PR은 main에 넣기 전에 빌드·테스트 오류를 확인하는 용도다.
  - 머지 후 main이 깨지면 머지한 사람이 즉시 고치거나 revert한다.
  - 공유 파일을 바꾼 PR은 관련 영역 담당자도 리뷰어로 지정한다.
  - PR 템플릿(`.github/pull_request_template.md`)의 체크리스트를 채운다.
- 충돌이 나면 **나중에 머지하는 사람**이 rebase로 해결한다. 남의 코드를 지워서 해결하지 않는다.

## 5. 인터페이스 변경 절차 (가장 중요)

프로그램과 프런트를 병렬로 개발하기 위해 `docs/INTERFACE.md`를 계약서로 쓴다.

1. instruction 이름·인자·계정 목록, 계정 구조체 필드, 이벤트, 에러 코드를 바꾸려면 **하나의 PR에서 함께** 수정한다:
   `docs/INTERFACE.md` + `anchor/.../src/{lib,state,errors,events,constants}.rs` 중 해당 파일 + `frontend/src/lib/solana/{types.ts,mock.ts}` + (빌드 가능하면) `scripts/sync-idl.sh`로 갱신한 `idl/`
2. PR 제목에 `[interface]` 접두어를 붙이고 팀 채널에 공지한다.
3. 프로그램 쪽(A·B 중 1명)과 프런트 쪽(C)이 모두 확인한 뒤 머지한다. 양쪽 코드가 같이 바뀌므로 이 경우만 2명 확인.
4. 추가(필드·instruction·에러 신규)는 언제든 가능. **삭제·이름 변경은 11/27 00:00 KST 이후 금지.**
5. `Project`/`Task` 계정의 필드 순서·크기를 바꾸면 이미 devnet에 만든 계정을 읽을 수 없다. PR 설명에 `state-breaking`을 적는다 (`anchor/CLAUDE.md` 배포 참고).

## 6. 환경

| 도구 | 버전 | 비고 |
|---|---|---|
| Rust | `anchor/rust-toolchain.toml` | 첫 빌드 성공 후 A가 정확한 버전으로 고정 |
| Solana CLI (Agave) | 4.1.2 | Anchor 1.2.x 권장 버전 |
| Anchor CLI / anchor-lang | 1.2.2 | `avm`으로 설치. TS 패키지는 `@anchor-lang/core` (구 `@coral-xyz/anchor` 사용 금지) |
| Node | 22.x | |
| pnpm | 10.x | npm/yarn 사용 금지 (lockfile 하나만 유지) |
| Next.js | 16.x | 학습 데이터와 API가 다를 수 있음 → `frontend/AGENTS.md` 참고 |

**클러스터·계정**
- 공용 스테이징: Solana **devnet**, 프로그램 ID는 `anchor/Anchor.toml`과 `frontend/.env.example`에 있다. **D만** `main` 기준으로 배포한다.
- 개인 개발: LiteSVM 테스트와 로컬 검증기(`anchor localnet`)를 쓴다. 개인이 devnet에 별도 프로그램을 배포하지 않는다 (`declare_id!`가 바뀌어 충돌함).
- devnet SOL은 https://faucet.solana.com 에서 받는다 (`solana airdrop`은 제한이 잦다).
- 키페어(`~/.config/solana/*.json`, `anchor/target/deploy/*-keypair.json`)와 시드 문구는 절대 커밋하지 않는다. `.env*`는 `.env.example`만 커밋한다.

## 7. 공통 명령어

```bash
# 프로그램
cd anchor
cargo check -p no_free_rider            # 빠른 타입 체크
cargo test -p no_free_rider --lib       # 단위 테스트 (CI와 동일)
../scripts/build-program.sh             # anchor build + IDL을 frontend/src/lib/solana/idl/로 복사
cargo test -p no_free_rider --test '*'  # LiteSVM 시나리오 (build-program.sh 후)
../scripts/deploy-devnet.sh             # devnet 배포 (D만)

# 프런트
cd frontend
cp .env.example .env.local              # 최초 1회
pnpm dev                                # 현재 S1~S16 화면은 목업 데이터로 동작 (frontend/CLAUDE.md)
pnpm lint && pnpm test && pnpm build
pnpm test:e2e                           # S1→S16 클릭 흐름 (Playwright)
```

CI(`.github/workflows/ci.yml`)는 PR마다 프로그램 check/단위 테스트, 프런트 lint/test/build를 돌린다. `anchor build`와 LiteSVM 시나리오는 로컬에서 실행한다.

**처음 세팅 (각자 1회)**
```bash
curl --proto '=https' --tlsv1.2 -sSfL https://solana-install.solana.workers.dev | bash   # Rust + Solana CLI + Anchor(avm) 일괄 설치
avm install 1.2.2 && avm use 1.2.2
anchor --version && solana --version     # 1.2.2 / 4.1.x 확인
solana config set --url devnet
solana-keygen new                        # 개인 지갑 (devnet 전용으로 쓴다)
cd frontend && pnpm install
```

## 8. 일정·범위 관리

| 날짜 (KST) | 목표 |
|---|---|
| 11/24 (화) | 뼈대 머지, 툴체인 설치, 첫 `anchor build` 성공 |
| 11/25 (수) | A·B 핸들러 구현, C·D 목업 기반 화면 |
| 11/26 (목) | devnet 첫 배포, 프런트 실연결 시작 |
| 11/27 (금) | **00:00 인터페이스 삭제·이름 변경 동결.** 통합·버그 수정 |
| 11/28 (토) | 데모 시나리오 리허설, README |
| 11/29 (일) | 제출 |

**MVP (이것만 끝나면 제출 가능)** — 프로젝트 생성(보증금 입금) → 팀원 참여(입금) → 태스크 균등 배분 → 시작 → 제출 → 승인 시 환급 / 반려 시 재제출 → 마감 후 정산(무임승차자 보증금이 완료자에게).

**하지 않는다:** 백엔드 서버, 인덱서, 메인넷 배포, 오프체인 결과물 자동 검증, 팀원 간 평가·평판 시스템.

**여유가 생기면 (순서대로):** 검토 지연 시 자동 승인(검토 타임아웃) → 모집 중 탈퇴·프로젝트 취소 → USDC(SPL) 보증금 → 태스크 마감일 개별 지정.

## 9. Claude 작업 규칙

- 작업 전 해당 영역의 `CLAUDE.md`와 `docs/INTERFACE.md`를 읽는다.
- 요청받은 사람의 **소유 파일 범위 밖은 수정하지 않는다.** 필요하면 변경 제안만 출력한다.
- 인터페이스를 바꿔야 하면 코드를 바꾸기 전에 사용자에게 §5 절차가 필요하다고 알린다.
- 설계 판단을 내렸다면 `docs/DECISIONS.md`에 한 줄 추가를 제안한다.
- 커밋/push/배포는 사용자가 요청할 때만.
