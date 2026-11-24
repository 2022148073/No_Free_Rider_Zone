# Architecture

## 계정 구조

```
no_free_rider (Anchor 프로그램, devnet)
├── Project PDA  ["project", leader, project_id]     프로젝트 상태 + 멤버 목록 + 보증금 lamports 보관
│   ├── Task PDA ["task", project, 0]
│   ├── Task PDA ["task", project, 1]
│   └── ...
└── Project PDA ...
```

- 보증금은 `Project` 계정에 lamports로 쌓인다. 프로그램이 소유한 계정이므로 지급은 System Program CPI 없이 lamports를 직접 옮긴다 (`vault.rs::pay_out`). 입금은 사용자 지갑 → Project로 System Program `transfer` CPI.
- 멤버 정보는 `Project.members` Vec 안에 둔다 (최대 8명). 멤버별 PDA를 따로 두지 않아 계정 수와 프런트 조회가 단순하다.
- 태스크는 개수가 많고 제출 링크 등 가변 데이터가 있어 별도 PDA로 둔다.
- 백엔드·인덱서는 없다. 프런트가 `getProgramAccounts`(Anchor `account.*.all()`)로 직접 읽는다.

## 상태 머신

```mermaid
stateDiagram-v2
    [*] --> Recruiting: create_project (팀장 입금)
    Recruiting --> Recruiting: join_project (팀원 입금)
    Recruiting --> Planning: lock_members (멤버 ≥ 2)
    Planning --> Planning: create_task
    Planning --> Active: start_project (멤버별 태스크 수 동일)
    Active --> Active: submit_task / review_task (마감 전)
    Active --> Settled: settle_project (마감 후, 누구나)
    Settled --> Settled: claim_settlement (멤버별 1회)
```

태스크: `Todo --submit--> InReview --approve--> Approved` / `InReview --reject--> Todo`

## 돈의 흐름

```
팀원 4명 × 보증금 1 SOL, 각자 태스크 2개  →  태스크당 환급 0.5 SOL

[Active]  A: 2/2 승인  → 1.0 SOL 환급 (완료자)
          B: 2/2 승인  → 1.0 SOL 환급 (완료자)
          C: 1/2 승인  → 0.5 SOL 환급
          D: 0/2 승인  → 0   SOL 환급   ← 무임승차
[Settled] settlement_pool = 0.5 (C) + 1.0 (D) = 1.5 SOL
          완료자 A, B가 0.75 SOL씩 claim_settlement
```

## 주요 흐름

```mermaid
sequenceDiagram
    actor L as 팀장
    actor M as 팀원
    participant P as Project PDA
    participant T as Task PDA

    L->>P: create_project(보증금 입금)
    M->>P: join_project(보증금 입금)
    L->>P: lock_members
    L->>T: create_task(assignee = M) × N
    L->>P: start_project (균등 배분 확인)
    M->>T: submit_task(결과물 링크)
    L->>T: review_task(approve)
    P-->>M: 태스크 환급 (deposit / task_count)
    Note over P: 마감 경과
    M->>P: settle_project
    M->>P: claim_settlement (완료자만 분배)
```

## 보안 모델

| 위협 | 대응 |
|---|---|
| 승인 없이 보증금 인출 | Project에서 lamports가 나가는 경로는 `review_task(approve)`와 `claim_settlement` 두 곳뿐. 둘 다 `vault.rs::pay_out`만 사용 |
| 본인 태스크 셀프 승인 | 검토자 ≠ 담당자. 팀장 태스크는 팀장 외 멤버가 검토 |
| 다른 사람 지갑으로 환급 가로채기 | `review_task`의 `assignee` 계정은 `address = task.assignee` 제약 |
| 정산금 중복 수령 | `MemberInfo.settled` 플래그 |
| 태스크 수를 조작해 환급액 왜곡 | 태스크 생성은 Planning에서만. Active 이후 `task_count` 고정 |
| Project 잔액이 rent-exempt 아래로 | 지급액은 항상 멤버별 `deposited - refunded` 이하이므로 rent 몫은 건드리지 않는다. `pay_out`에서 한 번 더 확인 |
| **팀장이 검토를 일부러 미룸** (팀원을 미완료자로 만들어 정산금 획득) | MVP에서는 막지 않는다. 여유 시 검토 타임아웃 후 자동 승인. README에 한계로 명시 |
| 팀장·팀원 담합으로 일 없이 승인 | 범위 밖 (온체인에서 결과물 품질을 판정할 수 없음). 제출 링크가 공개 기록으로 남는 것으로 대신함 |
