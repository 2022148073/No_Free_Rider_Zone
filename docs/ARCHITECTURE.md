# Architecture

> 프로그램 v0.2 기준. 명세는 [INTERFACE.md](INTERFACE.md), 비즈니스 규칙의 원본은 `frontend/src/lib/app/rules.ts`.

## 계정 구조

```
no_free_rider (Anchor 프로그램, devnet)
├── Project PDA  ["project", leader, project_id]   프로젝트 상태 + 멤버(≤6) + 보증금 금고(lamports)
│   ├── Task PDA ["task", project, 0]               담당자·포인트·승인·환급 기록
│   ├── Task PDA ["task", project, 1]
│   └── ...
└── Project PDA ...
```

- **보증금 금고 = Project PDA.** 입금은 System Program `transfer` CPI, 지급은 프로그램 소유 계정에서 lamports를 직접 옮긴다 (`vault.rs::pay_out` 하나로만).
- 멤버 정보는 `Project.members` Vec 안에 둔다. 멤버 순서가 태스크 승인 비트마스크의 index다.
- 태스크는 별도 PDA. 내용(제목·설명·완료 기준)은 오프체인이고 온체인에는 `content_hash`만 둔다.
- 서버·DB는 아직 없다. 프런트가 `getProgramAccounts`로 직접 읽는다. 오프체인 데이터는 Project/Task PDA 주소로 연결한다.

## 온체인 / 오프체인

| 온체인 (금전과 관련된 것) | 오프체인 (추후 서버·DB) |
|---|---|
| 보증금·풀·지급 누계, 멤버 지갑, 서명 여부 | 프로젝트 이름·설명 → `meta_hash` |
| 태스크 담당자·포인트·상태·승인 투표 | 태스크 제목·설명·완료 기준·마감일 → `content_hash` |
| 마감·정리 기간 시각 | 제출 링크·메모·파일 → `submission_hash` |
| 환급액, 정산 풀·수령 기록 | 합의서 전체 → `agreement_hash` |
| | 업무 스타일, AI 초안, 반려 사유, 표시 이름 |

해시 계산 규칙은 INTERFACE.md "해시"와 `frontend/src/lib/solana/hash.ts`.

## 상태 머신

```mermaid
stateDiagram-v2
    [*] --> Recruiting: create_project (팀장 입금)
    Recruiting --> Recruiting: join_project (팀원 입금)
    Recruiting --> Agreement: lock_members (정원 충족, 풀 고정)
    Agreement --> Agreement: create/update/remove_task
    Agreement --> Signing: propose_agreement (포인트 합 100, 전원 태스크 ≥1)
    Signing --> Agreement: request_changes
    Signing --> Active: sign_agreement (마지막 서명)
    Active --> Active: submit_task / review_task (마감 전)
    Active --> Cleanup: end_work_period (마감 후, 누구나)
    Cleanup --> Cleanup: take_over_task / submit / review (정리 종료 전)
    Cleanup --> Settled: settle_project (정리 종료 후, 누구나)
    Settled --> Settled: claim_settlement (대상 멤버당 1회)
```

태스크: `Todo --submit--> InReview --2/3 승인--> Done(환급)` / `InReview --반려--> Todo`

## 돈의 흐름

```
4명 × 1 SOL → 풀 4 SOL. 태스크 4개 × 25점 → 태스크당 1 SOL

[Active]  A 25점 승인 → A에게 1 SOL
          B 25점 승인 → B에게 1 SOL
          C 25점 승인 → C에게 1 SOL
          D 아무것도 안 함 (무임승차)
[Cleanup] B가 D의 태스크 인수 → 끝내면 B가 1 SOL (인수 보상)
          끝내지 못하면 ↓
[Settled] 정산 풀 = 4 − 3 = 1 SOL → 완료자 A·B·C가 0.333…씩 (마지막 수령자가 나머지 1 lamport)
          D는 0
```

- 태스크 금액 = `pool × points / 100` (내림). 내림 나머지는 정산 풀로 가서 완료자에게 분배된다 → 전체 지급액 = 풀.
- 완료자 = 원래 맡은 태스크를 **모두 직접** 끝낸 멤버. 완료자가 없으면 정산 풀을 전원이 나눈다.

## 보안 모델

| 위협 | 대응 |
|---|---|
| 권한 없는 수정 | 모든 instruction이 멤버 여부 확인, 멤버 확정은 팀장만. 태스크 계정은 `has_one = project` |
| 합의 후 금전 규칙 변경 | 태스크 생성·수정·삭제는 Agreement에서만. 서명은 `agreement_hash` 일치가 필요하고, 다시 제안하면 서명이 초기화된다 |
| 셀프 승인 | `reviewer != task.assignee` (`SelfReview`) |
| 중복 투표 | 멤버 index 비트마스크 (`AlreadyVoted`), 반려되면 초기화 |
| 중복 환급 | 환급은 InReview → Done 전이에서만 1회. Done 태스크는 다시 검토 불가 |
| 중복 정산 수령 | `MemberInfo.claimed` (`AlreadyClaimed`), 수령 대상 수 `recipients`로 상한 |
| 예치액 이상 지급 | `pay_out`에서 `paid_out ≤ pool` (`PayoutExceedsPool`). 풀은 `lock_members`에서 실제 금고 잔액과 대조 후 고정 |
| 금고가 rent 최소액 아래로 | `pay_out`에서 지급 후 잔액 ≥ rent-exempt 최소액 (`VaultBelowRent`) |
| 임의 지갑으로 환급 | 환급 계정 `address = task.assignee`, 정산금은 서명한 멤버 본인에게만 |
| 상태·시간 우회 | 모든 instruction이 상태를 확인. 입금 마감, 작업 마감, 정리 종료 시각을 `Clock`으로 검사 |
| 정수 오버플로 | 금액·포인트 연산은 `checked_*`, 태스크 금액은 u128로 계산 |
| 팀원 담합으로 일 없이 승인 | 범위 밖 (온체인에서 결과물 품질 판정 불가). `submission_hash`와 승인 기록이 공개로 남는다 |
| 정원 미달·합의 미완료로 보증금이 묶임 | 시작 전 마감이 지나면 누구나 `cancel_project`, 예치자가 `withdraw_deposit`으로 본인 예치액만 1회 반환 (pay_out 상한·rent 보존) |
