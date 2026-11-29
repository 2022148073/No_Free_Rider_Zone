# Devnet 배포 기록

> 프로그램 배포 이력과 검증 결과. 키페어·시드·환경변수 값은 여기에 적지 않는다 (공개 주소만).

## 현재 배포

| 항목 | 값 |
|---|---|
| 클러스터 | Solana **devnet** |
| Program ID | `2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK` |
| 인터페이스 | v0.3 (`docs/INTERFACE.md`) — 시작 전 취소·보증금 반환 포함 |
| 소스 | main `6044d90` (PR #11) |
| 바이너리 | `anchor/target/deploy/no_free_rider.so` 266,376 bytes, sha256 `6f9ca5a3c5ce4cc64569ade82a0f54660ba7672a67c18ab9b7ae3342201f8661` (배포본을 `solana program dump`로 받아 비교해 일치 확인) |
| 로더 | `BPFLoaderUpgradeab1e11111111111111111111111` (업그레이드 가능) |
| ProgramData | `5etFnMGWQ6QtLAEyqMHXfdcQvS1vznYfcfu1ZB3nsLBe` |
| 업그레이드 권한 | `AnNS8vH64eFGda75aa58NUqr65Cb54Jp4i7ZBZiNfcU6` (배포용 지갑) |
| 배포 시각 | 2026-11-29, slot 527446131 |
| 배포 트랜잭션 | `nVdUn4y8dzQ9FzGzPJn1PKg5MxpEuMJQne3xsuDEJjWYfaiJzGLD5oNDYTdj7JBQTpu1mjyhCPDrXurPxqpqosD` |
| 비용 | 약 1.356 SOL (ProgramData rent 1.354 + 수수료. 임시 버퍼는 배포 후 회수) |

- Explorer: https://explorer.solana.com/address/2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK?cluster=devnet
- 배포 트랜잭션: https://explorer.solana.com/tx/nVdUn4y8dzQ9FzGzPJn1PKg5MxpEuMJQne3xsuDEJjWYfaiJzGLD5oNDYTdj7JBQTpu1mjyhCPDrXurPxqpqosD?cluster=devnet

Program ID는 `anchor keys sync`로 `programs/no_free_rider/src/lib.rs`의 `declare_id!`, `anchor/Anchor.toml`(devnet·localnet), `frontend/src/lib/solana/config.ts` 기본값, `frontend/.env.example`, 공식 IDL 주소와 맞췄다.

## 키 보관 (커밋 금지)

| 파일 | 용도 |
|---|---|
| `anchor/target/deploy/no_free_rider-keypair.json` | 프로그램 키페어 (주소 = Program ID). 백업: 배포자 PC `~/.config/solana/no_free_rider-program-keypair.json` |
| `~/.config/solana/id.json` (배포자 PC) | 배포용 지갑 = 업그레이드 권한. 시드 문구 없이 생성했으므로 파일 자체가 유일한 원본 → 별도 백업 필수 |

둘 중 하나라도 잃으면 같은 Program ID로 업그레이드할 수 없다.

## 배포 명령

```bash
solana config set --url devnet                      # 기본 클러스터가 mainnet이면 반드시 먼저 바꾼다
solana balance                                      # 신규 배포는 약 2.72 SOL 필요 (버퍼 + ProgramData, 버퍼는 회수)
cd anchor
solana program deploy target/deploy/no_free_rider.so \
  --program-id target/deploy/no_free_rider-keypair.json \
  --url devnet --max-sign-attempts 100 --with-compute-unit-price 10000
solana program show 2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK --url devnet
```

- 같은 명령으로 업그레이드한다 (업그레이드 권한 지갑으로 서명).
- 공개 devnet RPC가 혼잡하면 버퍼 쓰기가 `Max retries exceeded`로 실패할 수 있다. 출력된 버퍼 주소로 `--buffer <주소>`를 붙여 다시 실행하면 남은 부분만 이어서 쓴다. 포기할 때는 `solana program close <버퍼 주소>`로 버퍼 SOL을 회수한다.
- 이번 배포는 `--use-rpc` 경로로 두 번 실패(재시도 초과·시간 초과)한 뒤, 같은 버퍼로 기본(TPU) 경로를 써서 완료했다.

## 프런트·서버 설정

`frontend/.env.local` (값은 커밋하지 않는다, 형식은 `.env.example`):

| 변수 | 값 |
|---|---|
| `NEXT_PUBLIC_CLUSTER` | `devnet` |
| `NEXT_PUBLIC_RPC_URL` | `https://api.devnet.solana.com` |
| `SOLANA_RPC_URL` | 같은 devnet RPC (서버의 온체인 확인용) |
| `NEXT_PUBLIC_PROGRAM_ID` | `2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK` |
| `NEXT_PUBLIC_USE_MOCK` | `false` (서비스 모드) |
| `SESSION_SECRET`, `DATABASE_URL`, `NVIDIA_API_KEY`, `AI_TIMEOUT_MS` | 서버 전용 (`NEXT_PUBLIC_` 금지). `DATABASE_URL`은 Supabase **Transaction pooler** PostgreSQL 연결 문자열 (`https://…supabase.co` REST 주소가 아니다) |

`NEXT_PUBLIC_*`는 빌드 시점에 번들에 들어간다. 값을 바꾸면 `pnpm build`를 다시 한다.

## 배포 후 검증 (2026-11-29)

배포된 프로그램에 실제 devnet 트랜잭션으로 확인했다. 지갑 서명은 브라우저 지갑 대신 테스트용 devnet 키페어 2개로 했고, 클라이언트 코드는 프런트의 `program.ts`·`hash.ts`를 그대로 썼다.

**1. 온체인 흐름** — 트랜잭션 15건 모두 finalized

- 생성(2명, 0.01 SOL, 짧은 마감) → 참여 → 멤버 확정 → 태스크 2개(50·50점) → 합의서 제안(해시 재계산 일치) → 전원 서명 → 제출 → 승인·환급(0.01 SOL) → 마감 → 정리 기간 → 정산(미완료 몫 → 완료자) → 수령
- 취소 테스트: 정원 미달로 입금 마감 경과 → `cancel_project` + `withdraw_deposit` 한 트랜잭션
- 거부 확인: `NotLeader`, `SelfReview`, Active 취소 `NotCancellable`, 무임승차자 수령 `NothingToClaim`, 중복 수령·반환 `AlreadyClaimed`, 입금 마감 전 취소 `NotCancellable`, 비예치자 반환 `NotMember`
- 두 프로젝트 모두 금고에 rent 최소액만 남음 (지급 총액 = 예치 총액)
- 프로젝트: `AyWDNn2i3LzoLZRCDy2BzWVmctDjWm9BjeVVKL4o2dUB`, 취소 프로젝트: `BqVY9w8MZn6HgMKX5vtjUyMyrg7t3YvQaXVzMt1XtMpt`

**2. 서버(Route Handler) + Supabase DB + 온체인 흐름** — 전 단계 통과 (`pnpm build && pnpm start`)

- 지갑 서명 로그인(nonce 1회) → 표시 이름 DB 저장 → 프로젝트·초대 링크 → 초대 수락 → 외부인 조회 403
- 온체인 생성 주소 = DB Project PDA, 각 단계를 `/api/sync`로 확정: 프로젝트(meta_hash) · 태스크 2개(content_hash) · 합의서(서버가 온체인 태스크로 계산한 해시 = 클라이언트 재계산, 온체인 버전) · 제출(담당자 서명, submission_hash) · 검토(검토자 서명, approve 인자)
- 거부 확인: 팀장 외 프로젝트 확정 403, 담당자 아닌 제출 400, 다른 레코드의 트랜잭션 재사용 409 ("already recorded for another record")
- 팀원 시점 DB 상세에서 프로젝트·태스크·합의서·제출·검토가 모두 confirmed, 정산까지 완료
- 프로젝트: `2KDUpD5VbSVKxDHxXh14DH4masaMkVtxjTG2jeQZPqyF` (DB에 `[TEST] Server flow` 테스트 데이터가 남아 있다)

검증 비용은 약 0.019 SOL (계정 rent·수수료), 테스트 지갑 잔액은 배포용 지갑으로 회수했다.

**아직 확인하지 않은 것**: 브라우저 지갑(Phantom) 서명 창과 S1~S16 화면 조작, 15초 재조회 반영, 서비스 모드에서 AI 초안 생성.

## 이력

| 날짜 | 버전 | Program ID | 비고 |
|---|---|---|---|
| 2026-11-29 | v0.3 | `2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK` | 첫 devnet 배포 |
