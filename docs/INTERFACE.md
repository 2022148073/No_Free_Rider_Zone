# Program Interface (v0.1)

> **단일 진실 공급원.** 이 문서, `anchor/programs/no_free_rider/src/{lib,state,errors,events,constants}.rs`, `frontend/src/lib/solana/types.ts`는 항상 1:1로 일치해야 한다.
> 변경 절차는 루트 `CLAUDE.md` §5. 변경 이력은 맨 아래에 적는다.

## 공통 규칙

- 프로그램: `no_free_rider` (Anchor 1.2.x), 클러스터 devnet. 프로그램 ID는 `anchor/Anchor.toml`.
- 금액은 **lamports(u64)**. 프런트에서는 `bigint`로 다루고 `Number`로 계산하지 않는다. 1 SOL = 1,000,000,000 lamports.
- 시각은 **Unix 초(i64)** (`Clock::get()?.unix_timestamp`). 프런트에서는 `number`.
- 문자열 상한은 **바이트** 기준이다. 한글 1자 = 3바이트. 프런트는 `TextEncoder`로 길이를 미리 검사한다.
- Anchor TS 클라이언트는 필드 이름을 camelCase로 바꾼다 (`deposit_lamports` → `depositLamports`). 아래 표는 Rust 이름이다.
- 에러는 Anchor 커스텀 에러 `NfrError` (코드 6000부터 순서대로). 프런트는 에러 **이름**으로 분기한다.

## 상수 (`constants.rs`)

| 이름 | 값 | 설명 |
|---|---|---|
| `PROJECT_SEED` | `b"project"` | |
| `TASK_SEED` | `b"task"` | |
| `MAX_MEMBERS` | 8 | 팀장 포함 |
| `MIN_MEMBERS` | 2 | `lock_members` 조건 |
| `MAX_TASKS` | 64 | 프로젝트당 |
| `MIN_DEPOSIT_LAMPORTS` | 10,000,000 (0.01 SOL) | 1인 보증금 하한 |
| `NAME_MAX_LEN` | 64 바이트 | 프로젝트 이름 |
| `TITLE_MAX_LEN` | 96 바이트 | 태스크 제목 |
| `URI_MAX_LEN` | 200 바이트 | 결과물 링크 |

## PDA

| 계정 | seeds |
|---|---|
| `Project` | `["project", leader, project_id.to_le_bytes() (u64)]` |
| `Task` | `["task", project, index.to_le_bytes() (u32)]` — `index`는 생성 순서 0, 1, 2 … (`project.task_count`) |

보증금은 `Project` 계정의 lamports로 보관한다 (rent-exempt 최소액 + 미환급 보증금).

## Instructions

| instruction | 인자 | 계정 (mut = ✎, signer = ✍) | 상태 조건 | 권한 | 담당 |
|---|---|---|---|---|---|
| `create_project` | `project_id: u64, name: String, deposit_lamports: u64, deadline: i64` | leader ✍✎, project ✎(init), system_program | – | 누구나 (= 팀장) | A |
| `join_project` | – | member ✍✎, project ✎, system_program | Recruiting | 비멤버 | A |
| `lock_members` | – | leader ✍, project ✎ | Recruiting → Planning | 팀장 | A |
| `create_task` | `assignee: Pubkey, title: String` | leader ✍✎, project ✎, task ✎(init), system_program | Planning | 팀장 | B |
| `start_project` | – | leader ✍, project ✎ | Planning → Active | 팀장 | A |
| `submit_task` | `submission_uri: String` | assignee ✍, project, task ✎ | Active, 마감 전, task `Todo` | 담당자 | B |
| `review_task` | `approve: bool` | reviewer ✍, project ✎, task ✎, assignee ✎ | Active, 마감 전, task `InReview` | 검토자 (아래) | B |
| `settle_project` | – | caller ✍, project ✎ | Active, 마감 후 → Settled | 누구나 | A |
| `claim_settlement` | – | member ✍✎, project ✎ | Settled | 멤버 (1회) | A |

**동작 상세**

- `create_project`: 팀장이 `members[0]`이 되고 `deposit_lamports`를 즉시 입금한다. `deadline`은 현재 시각보다 미래여야 한다. `project_id`는 팀장이 고르는 값 (프런트는 `Date.now()` 사용).
- `join_project`: `deposit_lamports`만큼 입금하고 `members`에 추가된다. 이미 멤버거나 `MAX_MEMBERS` 초과면 실패.
- `lock_members`: 멤버가 `MIN_MEMBERS` 이상이어야 한다. 이후 참여 불가.
- `create_task`: `assignee`는 멤버여야 한다. 해당 멤버의 `task_count`를 1 올린다. task PDA의 index는 호출 시점의 `project.task_count`.
- `start_project`: **모든 멤버의 `task_count`가 같고 1 이상**이어야 한다 (균등 배분).
- `submit_task`: `Todo → InReview`. `submission_uri`는 결과물 링크 (GitHub PR, 문서 등).
- `review_task`
  - 검토자: 담당자가 팀장이 아니면 **팀장**, 담당자가 팀장이면 **팀장이 아닌 멤버 누구나**. 본인 태스크는 본인이 검토할 수 없다.
  - `approve = true`: `InReview → Approved`. 환급액을 `project`에서 `assignee`로 지급한다.
    - 환급액 = `deposited / task_count`. 단, 이번이 그 멤버의 마지막 승인이면 `deposited - refunded` (나머지 전부).
    - 그 멤버의 모든 태스크가 승인되면 `project.completed_members += 1`.
  - `approve = false`: `InReview → Todo`, `reject_count += 1`. 재제출 가능.
- `settle_project`: `deadline`이 지난 뒤 호출. `settlement_pool` = 모든 멤버의 `deposited - refunded` 합계. 상태를 `Settled`로 바꾼다. 마감 후에는 제출·검토가 불가하다.
- `claim_settlement`
  - `completed_members > 0`: 모든 태스크를 끝낸 멤버만 `settlement_pool / completed_members`를 받는다. 마지막으로 수령하는 완료자가 나머지(반올림 잔액)를 받는다.
  - `completed_members == 0`: 아무도 완료하지 못한 경우. 각 멤버가 본인의 `deposited - refunded`를 회수한다.
  - 멤버당 1회 (`settled = true`).

## 계정 (`state.rs`)

```rust
pub struct Project {
    pub leader: Pubkey,
    pub project_id: u64,
    pub name: String,               // ≤ NAME_MAX_LEN 바이트
    pub deposit_lamports: u64,      // 1인 보증금
    pub deadline: i64,              // Unix 초
    pub status: ProjectStatus,
    pub task_count: u32,            // 생성된 태스크 수 = 다음 task index
    pub completed_members: u8,      // 모든 태스크가 승인된 멤버 수
    pub settlement_pool: u64,       // settle_project 시점의 미환급 보증금 합계
    pub claimed_completers: u8,     // claim_settlement를 마친 완료자 수 (나머지 처리용)
    pub members: Vec<MemberInfo>,   // ≤ MAX_MEMBERS, [0]은 팀장
    pub created_at: i64,
    pub bump: u8,
}

pub struct MemberInfo {
    pub wallet: Pubkey,
    pub deposited: u64,
    pub refunded: u64,              // 태스크 승인으로 돌려받은 누적액
    pub task_count: u16,
    pub approved_count: u16,
    pub settled: bool,              // claim_settlement 완료 여부
}

pub enum ProjectStatus { Recruiting, Planning, Active, Settled }

pub struct Task {
    pub project: Pubkey,
    pub index: u32,
    pub assignee: Pubkey,
    pub title: String,              // ≤ TITLE_MAX_LEN 바이트
    pub submission_uri: String,     // ≤ URI_MAX_LEN 바이트, 제출 전 ""
    pub status: TaskStatus,
    pub reject_count: u8,
    pub submitted_at: i64,          // 0 = 미제출
    pub reviewed_at: i64,           // 0 = 미검토
    pub refunded: u64,              // 승인 시 지급된 환급액
    pub bump: u8,
}

pub enum TaskStatus { Todo, InReview, Approved }
```

조회 방법 (프런트, 백엔드 없음):
- 프로젝트 1개: `program.account.project.fetch(address)`
- 내 프로젝트 목록: `program.account.project.all()` 후 `members`에 내 지갑이 있는 것만 필터 (Vec 안이라 memcmp 불가)
- 프로젝트의 태스크: `program.account.task.all([{ memcmp: { offset: 8, bytes: project.toBase58() } }])`

## 이벤트 (`events.rs`)

| 이벤트 | 필드 |
|---|---|
| `ProjectCreated` | `project, leader, name, deposit_lamports, deadline` |
| `MemberJoined` | `project, member` |
| `MembersLocked` | `project, member_count` |
| `TaskCreated` | `project, task, index, assignee` |
| `ProjectStarted` | `project, task_count` |
| `TaskSubmitted` | `project, task, assignee, submission_uri` |
| `TaskReviewed` | `project, task, reviewer, approved, refunded` |
| `ProjectSettled` | `project, settlement_pool, completed_members` |
| `SettlementClaimed` | `project, member, amount` |

## 에러 (`errors.rs`, `NfrError`)

| 이름 | 의미 |
|---|---|
| `NameTooLong` / `TitleTooLong` / `UriTooLong` | 문자열 바이트 상한 초과 |
| `EmptyString` | 이름·제목·링크가 비어 있음 |
| `DepositTooSmall` | `deposit_lamports < MIN_DEPOSIT_LAMPORTS` |
| `DeadlineInPast` | 생성 시 `deadline`이 현재 이전 |
| `InvalidStatus` | 프로젝트 상태가 instruction 조건과 다름 |
| `InvalidTaskStatus` | 태스크 상태가 instruction 조건과 다름 |
| `NotLeader` | 팀장 전용 |
| `NotMember` | 멤버가 아님 |
| `AlreadyMember` | 이미 참여함 |
| `ProjectFull` | `MAX_MEMBERS` 초과 |
| `NotEnoughMembers` | `MIN_MEMBERS` 미만으로 `lock_members` |
| `TooManyTasks` | `MAX_TASKS` 초과 |
| `UnequalTaskCounts` | 멤버별 태스크 수가 다르거나 0인 멤버가 있음 |
| `NotAssignee` | 담당자가 아님 / assignee 계정 불일치 |
| `InvalidReviewer` | 검토 권한 없음 (본인 태스크 포함) |
| `DeadlinePassed` | 마감 후 제출·검토 시도 |
| `DeadlineNotReached` | 마감 전 `settle_project` |
| `AlreadyClaimed` | 정산금 이미 수령 |
| `NothingToClaim` | 받을 정산금 없음 (미완료자) |
| `MathOverflow` | 산술 오버플로 |

## 변경 이력

| 버전 | 날짜 | 내용 |
|---|---|---|
| v0.1 | 2026-11-24 | 최초 작성 (뼈대) |
