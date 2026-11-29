# Program Interface (v0.2)

> **단일 진실 공급원.** 이 문서, `anchor/programs/no_free_rider/src/{lib,state,errors,events,constants}.rs`, `frontend/src/lib/solana/types.ts`는 항상 1:1로 일치해야 한다.
> 변경 절차는 루트 `CLAUDE.md` §5. 변경 이력은 맨 아래에 적는다.
> v0.2는 **프런트 목업의 비즈니스 규칙**(`frontend/src/lib/app/rules.ts`, `store.ts`)을 기준으로 한다. 단 보증금은 USDC 대신 **SOL**.

## 공통 규칙

- 프로그램: `no_free_rider` (Anchor 1.2.x), 클러스터 devnet. 프로그램 ID는 `anchor/Anchor.toml`.
- IDL: `frontend/src/lib/solana/idl/no_free_rider.json`, TS 타입 `idl/no_free_rider.ts` (`scripts/sync-idl.sh`).
- 금액은 **lamports(u64)**, 프런트에서는 `bigint`. 시각은 **Unix 초(i64)** (`Clock::get()`).
- 해시 인자는 모두 **sha256 32바이트**. 프런트는 `frontend/src/lib/solana/hash.ts`로 만든다 (아래 "해시").
- 에러는 Anchor 커스텀 에러 `NfrError` (코드 6000부터 순서대로). 프런트는 에러 **이름**으로 분기한다.
- **온체인**: 보증금·상태·멤버 지갑·담당자·포인트·승인·마감·환급·정산 기록 (금전 이동과 관련된 것).
  **오프체인**(추후 서버·DB): 프로젝트 이름·설명, 태스크 제목·설명·완료 기준·마감일, 업무 스타일, AI 초안, 검토·반려 사유, 제출물 원본, 표시 이름.
  둘은 **Project PDA 주소(또는 leader + project_id)**, **Task PDA 주소(또는 project + index)** 로 연결하고, 내용은 해시로 변경 여부를 검증한다.

## 상수 (`constants.rs`)

| 이름 | 값 | 설명 |
|---|---|---|
| `PROJECT_SEED` / `TASK_SEED` | `b"project"` / `b"task"` | |
| `MIN_MEMBERS` / `MAX_MEMBERS` | 2 / 6 | 팀장 포함 |
| `MAX_TASKS` | 32 | 프로젝트당 누적 생성 수 |
| `TOTAL_POINTS` | 100 | 합의서 포인트 합계 |
| `MIN_DEPOSIT_LAMPORTS` | 10,000,000 (0.01 SOL) | 1인 보증금 하한 |
| `MAX_CLEANUP_PERIOD_SECS` | 2,592,000 (30일) | 정리 기간 상한 (하한 1초 — 데모용 짧은 기간 가능) |

## PDA

| 계정 | seeds |
|---|---|
| `Project` | `["project", leader, project_id.to_le_bytes() (u64)]` |
| `Task` | `["task", project, index.to_le_bytes() (u32)]` — `index` = 생성 시점의 `project.task_count` (삭제해도 재사용 안 함) |

IDL에는 PDA seed가 들어 있지 않으므로 클라이언트가 직접 계산해 계정으로 넘긴다 (`frontend/src/lib/solana/pda.ts`).
보증금 금고는 별도 계정 없이 **Project PDA 자체**다 (rent-exempt 최소액 + 미지급 보증금).

## 상태 흐름

`Recruiting → Agreement → Signing → Active → Cleanup → Settled` (Signing → Agreement: 변경 요청)
시작 전 취소: `Recruiting | Agreement | Signing → Cancelled` (마감 조건이 지났을 때만, 아래 `cancel_project`)
태스크: `Todo → InReview → Done` (반려 시 `InReview → Todo`)

## Instructions

| instruction | 인자 | 계정 (✍ signer, ✎ mut) | 상태·시간 조건 | 권한 |
|---|---|---|---|---|
| `create_project` | `project_id: u64, meta_hash: [u8;32], deposit_lamports: u64, team_size: u8, deposit_deadline: i64, deadline: i64, cleanup_period: i64` | leader ✍✎, project ✎(init), system_program | `now < deposit_deadline ≤ deadline` | 누구나 (= 팀장) |
| `join_project` | – | member ✍✎, project ✎, system_program | Recruiting, `now ≤ deposit_deadline`, 빈자리 | 비멤버 |
| `lock_members` | – | leader ✍, project ✎ | Recruiting, 정원 충족 → Agreement | 팀장 |
| `create_task` | `assignee: Pubkey, points: u16, content_hash: [u8;32]` | author ✍✎, project ✎, task ✎(init), system_program | Agreement | 멤버 (담당자도 멤버) |
| `update_task` | `assignee, points, content_hash` | author ✍, project ✎, task ✎ | Agreement | 멤버 |
| `remove_task` | – | author ✍, project ✎, task ✎(close), payer ✎ (= task.payer) | Agreement | 멤버 |
| `propose_agreement` | `agreement_hash: [u8;32]` | member ✍, project ✎ | Agreement, 포인트 합 100, 전원 태스크 ≥1, `now < deadline` → Signing | 멤버 |
| `sign_agreement` | `agreement_hash: [u8;32]` | member ✍, project ✎ | Signing, 해시 일치, `now < deadline`. **전원 서명 시 Active** | 멤버 (1회) |
| `request_changes` | – | member ✍, project ✎ | Signing → Agreement, 서명 초기화 | 멤버 |
| `submit_task` | `submission_hash: [u8;32]` | assignee ✍, project, task ✎ | 작업 창(아래), task Todo → InReview | 현재 담당자 |
| `review_task` | `approve: bool` | reviewer ✍, project ✎, task ✎, assignee ✎ (= task.assignee) | 작업 창, task InReview | 담당자 외 멤버, 제출당 1표 |
| `end_work_period` | – | caller ✍, project ✎ | Active, `now ≥ deadline` → Cleanup | 누구나 |
| `take_over_task` | – | member ✍, project, task ✎ | Cleanup, `now < cleanup_ends_at`, task Todo, 남의 태스크 | 멤버 |
| `settle_project` | – | caller ✍, project ✎ | Cleanup, `now ≥ cleanup_ends_at` → Settled | 누구나 |
| `claim_settlement` | – | member ✍✎, project ✎ | Settled, 미수령, 수령 대상 | 멤버 (본인 지갑) |
| `cancel_project` | – | caller ✍, project ✎ | 시작 전(Recruiting·Agreement·Signing)이고 ① 정원 미달로 `now > deposit_deadline` 또는 ② `now ≥ deadline` → Cancelled | 누구나 (팀장 응답 불필요) |
| `withdraw_deposit` | – | member ✍✎, project ✎ | Cancelled, 미반환 | 예치한 멤버 (본인 지갑, 1회) |

**작업 창** (제출·검토 가능): Active이면 `now < deadline`, Cleanup이면 `now < cleanup_ends_at`.

**동작 상세**

- `create_project`: 팀장이 `members[0]`이 되고 보증금을 즉시 예치한다. `team_size` 2~6, `cleanup_period` 1초~30일.
- `lock_members`: `pool = Σ deposited`(= 1인 보증금 × 인원)로 고정한다. 금고 잔액 ≥ rent 최소액 + pool인지 확인한다. 정원 미달·합의 미완료로 마감이 지나면 `cancel_project` → `withdraw_deposit`으로 반환한다.
- `cancel_project` / `withdraw_deposit`: Recruiting에서는 풀이 아직 고정되지 않았으므로 취소 시 `pool = Σ deposited`로 고정한다. 반환은 `vault::pay_out`(paid_out ≤ pool, rent 최소액 보존)으로 `deposited`만큼, `members[i].claimed`로 1회만, `refunded`에 기록한다. Active 이후는 마감이 지나도 취소할 수 없다. 취소 후에는 모든 instruction이 상태 검사로 막힌다 (합의 단계에서 만든 태스크 계정의 rent는 남는다).
- `create_task` / `update_task` / `remove_task`: 멤버별 `points`·`task_count`와 프로젝트 `total_points`·`live_tasks`를 갱신한다. `points` 1~100. 태스크 계정 rent는 만든 사람(`payer`)이 내고 삭제 시 돌려받는다.
- `propose_agreement`: `agreement_hash`를 기록하고 `agreement_version += 1`, 모든 서명을 지운다. **Signing부터 태스크(담당자·포인트·내용 해시)는 바뀌지 않는다.**
- `sign_agreement`: 제출한 해시가 제안된 해시와 같아야 한다 → 모두가 같은 합의서에 서명했음을 보장. 마지막 서명에서 Active로 넘어간다 (`ProjectStarted`).
- `review_task`
  - 승인 기준: 담당자를 뺀 인원의 **⌈2/3⌉ 이상, 최소 1명** (2명 팀 1 / 3·4명 2 / 5명 3 / 6명 4).
  - 승인: 투표 비트마스크(`approvals`)에 기록, 같은 멤버의 중복 투표는 `AlreadyVoted`. 기준을 채우면 Done이 되고 **`pool × points / 100`(내림)** 을 `assignee`에게 지급한다. 지급 대상 계정은 `task.assignee`와 같아야 한다.
  - 원래 담당자가 직접 끝낸 태스크만 담당자의 `done_points`에 더한다. 인수한 태스크의 금액은 인수자가 받지만(인수 보상) 완료 판정에는 들어가지 않는다.
  - 반려: Todo로 되돌리고 `approvals = 0`, `reject_count += 1`. 사유는 오프체인.
- `take_over_task`: `original_assignee`(처음 한 번만)를 기록하고 담당자를 호출자로 바꾼다. 제출·승인 기록을 지운다.
- `settle_project`: `settlement_pool = pool − paid_out` (미완료 태스크 몫 + 내림 나머지). **완료자**(`points > 0 && done_points == points`)가 있으면 그들만, 없으면 전원(`settle_all`)이 수령 대상이다.
- `claim_settlement`: `settlement_pool / recipients`를 받고, **마지막 수령자가 나눗셈 나머지까지** 받는다 → 정산금 합계 = settlement_pool. 대상이 아니면 `NothingToClaim`.

**금고 불변식** (`vault.rs::pay_out` — 금고에서 lamports가 나가는 유일한 경로)
- `paid_out ≤ pool` (`PayoutExceedsPool`)
- 지급 후 금고 잔액 ≥ rent-exempt 최소액 (`VaultBelowRent`)
- 모든 정산이 끝나면 `paid_out == pool`, 금고에는 rent 최소액만 남는다.

## 계정 (`state.rs`)

```rust
pub struct Project {
    pub leader: Pubkey,
    pub project_id: u64,
    pub meta_hash: [u8; 32],        // 오프체인 프로젝트 정보 sha256
    pub deposit_lamports: u64,      // 1인 보증금
    pub team_size: u8,
    pub status: ProjectStatus,
    pub created_at: i64,
    pub deposit_deadline: i64,
    pub deadline: i64,              // 작업 마감
    pub cleanup_period: i64,        // 정리 기간 길이 (초)
    pub cleanup_ends_at: i64,       // Cleanup 진입 시 설정
    pub pool: u64,                  // lock_members에서 고정
    pub paid_out: u64,              // 태스크 환급 + 정산금 누계 (≤ pool)
    pub task_count: u32,            // 다음 task index
    pub live_tasks: u32,
    pub total_points: u16,
    pub agreement_hash: [u8; 32],
    pub agreement_version: u32,
    pub settlement_pool: u64,
    pub recipients: u8,
    pub settle_all: bool,
    pub claimed_recipients: u8,
    pub settlement_paid: u64,
    pub members: Vec<MemberInfo>,   // ≤ 6, [0]은 팀장. 순서가 approvals 비트 index
    pub bump: u8,
}

pub struct MemberInfo {
    pub wallet: Pubkey,
    pub deposited: u64,
    pub points: u16,                // 원래 배정 포인트 (합의 후 고정)
    pub task_count: u16,
    pub done_points: u16,           // 원래 태스크 중 본인이 끝낸 포인트
    pub refunded: u64,              // 태스크 승인으로 받은 금액 (인수 보상 포함)
    pub signed: bool,
    pub claimed: bool,
    pub settlement: u64,            // 정산금으로 받은 금액
}

pub enum ProjectStatus { Recruiting, Agreement, Signing, Active, Cleanup, Settled }

pub struct Task {
    pub project: Pubkey,
    pub index: u32,
    pub assignee: Pubkey,
    pub original_assignee: Option<Pubkey>,
    pub points: u16,
    pub content_hash: [u8; 32],     // 오프체인 태스크 내용 sha256
    pub status: TaskStatus,
    pub submission_hash: [u8; 32],  // 오프체인 제출물 sha256 (미제출 0)
    pub submitted_at: i64,
    pub approvals: u8,              // 승인한 멤버 index 비트마스크
    pub reject_count: u8,
    pub refunded: u64,              // 승인 시 지급액
    pub done_at: i64,
    pub payer: Pubkey,              // rent 낸 사람 (remove_task 반환 대상)
    pub bump: u8,
}

pub enum TaskStatus { Todo, InReview, Done }
```

조회 (프런트, 서버 없이):
- 프로젝트 1개: `program.account.project.fetch(address)`
- 내 프로젝트: `program.account.project.all()` 후 `members`에 내 지갑이 있는 것만 (Vec 안이라 memcmp 불가)
- 프로젝트의 태스크: `program.account.task.all([{ memcmp: { offset: 8, bytes: project.toBase58() } }])`

## 해시 (`frontend/src/lib/solana/hash.ts`)

모두 sha256, 필드 순서를 고정한 JSON(`v: 1`)으로 계산한다. 같은 입력이면 누구나 같은 해시를 얻는다.

| 인자 | 내용 |
|---|---|
| `meta_hash` | `{v, name, description}` |
| `content_hash` | `{v, title, description, criteria[], due}` |
| `submission_hash` | `{v, url, note, fileName}` |
| `agreement_hash` | `{v, project, depositLamports(문자열), teamSize, deadline, cleanupPeriod, tasks: [{index, assignee, points, contentHash}] (index 순)}` |

검증: 오프체인 DB의 내용을 같은 방식으로 해시해 온체인 값과 비교한다. 합의서는 서명 시점에 해시가 일치해야 하고, 서명 이후에는 온체인 태스크가 바뀌지 않는다.

## 이벤트 (`events.rs`)

| 이벤트 | 필드 |
|---|---|
| `ProjectCreated` | `project, leader, project_id, deposit_lamports, team_size` |
| `MemberJoined` | `project, member, deposited` |
| `MembersLocked` | `project, pool` |
| `TaskSaved` | `project, task, index, assignee, points, content_hash` (생성·수정) |
| `TaskRemoved` | `project, task, index` |
| `AgreementProposed` | `project, agreement_hash, version` |
| `AgreementSigned` | `project, member, agreement_hash` |
| `ChangesRequested` | `project, member` |
| `ProjectStarted` | `project, agreement_hash` |
| `TaskSubmitted` | `project, task, assignee, submission_hash` |
| `TaskReviewed` | `project, task, reviewer, approved, approvals, refunded` (완료 시 지급액, 아니면 0) |
| `CleanupStarted` | `project, cleanup_ends_at` |
| `TaskTakenOver` | `project, task, from, to` |
| `ProjectSettled` | `project, settlement_pool, recipients, settle_all` |
| `SettlementClaimed` | `project, member, amount` |
| `ProjectCancelled` | `project, pool` |
| `DepositWithdrawn` | `project, member, amount` |

## 에러 (`errors.rs`, `NfrError`, 6000부터)

`InvalidTeamSize`, `DepositTooSmall`, `InvalidDeadline`, `InvalidCleanupPeriod`, `InvalidStatus`, `InvalidTaskStatus`, `NotLeader`, `NotMember`, `AlreadyMember`, `ProjectFull`, `DepositWindowClosed`, `TeamNotFull`, `TooManyTasks`, `PointsOutOfRange`, `PointsTotalNot100`, `MemberWithoutTask`, `AgreementHashMismatch`, `AlreadySigned`, `NotAssignee`, `SelfReview`, `AlreadyVoted`, `OutsideWorkWindow`, `DeadlineNotReached`, `CleanupNotEnded`, `NotTakeable`, `AlreadyClaimed`, `NothingToClaim`, `PayoutExceedsPool`, `VaultBelowRent`, `AccountMismatch`, `MathOverflow`, `NotCancellable`

(순서대로 6000~6031. 사용자 문구는 `frontend/src/lib/solana/errors.ts`.)

## 프런트 목업과의 차이

| 항목 | 프런트 목업 (`lib/app`) | 프로그램 v0.2 |
|---|---|---|
| 보증금 | USDC | **SOL** |
| 태스크 금액 반올림 | 최대 잔여 방식 (합계 = 풀) | 내림, 나머지는 정산 풀 → 완료자에게 (합계는 같음) |
| 환급 시점 | 정산 화면에서 한 번에 표시 | 승인 즉시 지급, 미완료분만 정산 때 분배 |
| ready / progress | 별도 상태 | `Todo` 하나 ("Start task"는 오프체인 표시) |
| 반려 | 사유 저장 | 횟수만, 사유는 오프체인 |
| 정리 기간 | 2일 고정 | 생성 시 `cleanup_period`로 지정 |
| 정원 미달 취소·환불 | 문구만 있음 | `cancel_project` + `withdraw_deposit` (서비스 모드 S5·S7·S10 버튼) |

## 미구현

- 정산 후 프로젝트·태스크 계정 닫기 (rent 회수)

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-11-24 | 최초 작성 (뼈대) |
| v0.2 | 2026-11-29 | 프런트 목업 규칙 기준으로 재설계: 포인트(합 100), 전원 서명, 2/3 승인, 정리 기간·인수, 완료자 정산. SOL 보증금. 해시 연결. |
| v0.3 | 2026-11-29 | 시작 전 취소·보증금 반환(`cancel_project`, `withdraw_deposit`, `Cancelled` 상태 추가 — enum 맨 뒤라 기존 계정 호환), `NotCancellable` 에러, 이벤트 2개. Program ID `2JH4JB1CAhBg664KYX74HMwJpjK8sUsaTU3Rvy52tthK`. |
