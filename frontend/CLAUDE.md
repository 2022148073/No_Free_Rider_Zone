# frontend/ 지침

@AGENTS.md

루트 `CLAUDE.md`와 `docs/INTERFACE.md`를 먼저 읽는다. 여기는 프런트 영역에만 해당하는 규칙이다.

## 현재 상태: 화면 목업 (지갑·체인 미연결)

S1~S16 화면은 HTML 시안을 그대로 옮겼고, **모든 데이터는 `src/lib/app/`의 목업 저장소**에서 온다. 실제 지갑·Solana 프로그램은 연결하지 않는다.

**주의: 시안의 규칙은 `docs/INTERFACE.md` v0.1과 다르다.** 실연결 전에 팀이 어느 쪽으로 맞출지 정해야 한다 (루트 §5 `[interface]` 절차).

| 항목 | 시안·목업 (`src/lib/app`) | INTERFACE.md v0.1 (프로그램) |
|---|---|---|
| 보증금 | USDC | SOL |
| 배분 | 태스크마다 포인트 (합계 100), 포인트 비율로 환급 | 멤버별 태스크 개수 동일, 보증금 ÷ 개수 |
| 합의 | 전원 서명 후 시작 | 팀장이 `start_project` |
| 검토 | 담당자 외 멤버 2/3 승인 | 팀장 1명 (팀장 태스크는 다른 멤버) |
| 마감 후 | 정리 기간에 미완료 태스크 인수(takeover) → 끝낸 사람이 금액 수령 | 미환급분을 완료자에게 균등 분배 |
| 그 외 | 업무 스타일, AI 초안, 변경 요청, 기여 보고서 | 없음 (오프체인으로 둘지 결정 필요) |

## 스택

Next.js 16 (App Router, Cache Components 활성화), React 19, Tailwind CSS 4, TypeScript, pnpm, Vitest, Playwright.
Solana 실연결용 계층(`src/lib/solana/`)은 뼈대만 있고 지금은 쓰지 않는다: `@solana/web3.js` **1.x**, `@solana/wallet-adapter-react`, `@anchor-lang/core` 1.2.x (`@coral-xyz/anchor` 금지, web3.js 2.x로 올리지 않음).

## 화면과 경로 (화면 하나 = 파일 하나)

화면 컴포넌트는 `src/components/screens/SxxName.tsx`, 경로 파일은 `src/app/(workspace)/...`의 `page.tsx`가 그 화면을 import만 한다. 모달 화면은 뒤에 깔리는 화면과 함께 렌더링한다.

| 화면 | 경로 | 파일 | 다음 화면 |
|---|---|---|---|
| S1 Connect wallet | `/` | `S01ConnectWallet` | Connect → S2 |
| S2 My Projects | `/projects` | `S02MyProjects` | New project → S3, View invitation → S4, Open project → 단계별 화면 |
| S3 Create project (S2 위 모달) | `/projects/new` | `S03CreateProject` | Create → 초대 링크 → Open waiting room → S5 |
| S4 Notifications · invitation | `/notifications` | `S04Invitation` | Join → S5 |
| S5 Waiting room | `/projects/[projectId]/waiting` | `S05WaitingRoom` | Working style → S6, Write team agreement → S7 |
| S6 My working style (S5 위 모달) | `.../waiting/style` | `S06WorkingStyle` | Save → S5 |
| S7 Team agreement editor | `.../agreement` | `S07AgreementEditor` | Draft with AI → S8, Send signature request → S10 |
| S8 Draft with AI setup (S7 위 모달) | `.../agreement/draft` | `S08AiDraftSetup` | Generate → S9 |
| S9 AI draft result (S7 위 모달) | `.../agreement/draft/result` | `S09AiDraftResult` | Use this draft → S7, Back to setup → S8 |
| S10 Agreement signing | `.../signing` | `S10AgreementSigning` | 전원 서명 → S11, Request changes → S7 |
| S11 Project dashboard | `/projects/[projectId]` | `S11ProjectDashboard` | 카드 → S12/S13, Fast-forward → S14 |
| S12 Task detail & submission (보드 위 모달) | `.../tasks/[taskId]` | `S12TaskSubmission` | Submit → 보드 |
| S13 Review submission (보드 위 모달) | `.../tasks/[taskId]/review` | `S13ReviewSubmission` | Approve/Reject → 보드 |
| S14 Cleanup period (takeover) | `.../cleanup` | `S14CleanupPeriod` | End cleanup & settle → S15 |
| S15 Settlement result | `.../settlement` | `S15Settlement` | View contribution report → S16 |
| S16 Contribution report | `.../report` | `S16ContributionReport` | Back to settlement → S15 |

`ProjectGate`가 프로젝트 단계에 맞지 않는 화면을 막고 "현재 단계로 가기" 버튼을 보여 준다. 단계 → 화면 매핑은 `src/lib/app/routes.ts`의 `projectHome()`.

## 구조와 소유

| 경로 | 내용 | 소유 |
|---|---|---|
| `src/lib/app/` | 목업 도메인 타입·규칙·저장소·경로 (`types`, `rules`, `store`, `seed`, `routes`, `format`) | C |
| `src/lib/solana/` | 실연결용 체인 계층 (아직 미사용) | C (`types.ts`, `mock.ts`는 공유 ★) |
| `src/components/screens/S01~S06` | 진입·프로젝트·초대·대기실·업무 스타일 | C |
| `src/components/screens/S07~S16` | 합의서·AI 초안·서명·보드·제출·검토·정리·정산·보고서 | D |
| `src/components/shell/` | 사이드바·상단 바 (`AppShell`) | C |
| `src/components/project/`, `task/` | 보드·팀 현황·태스크 편집 | D |
| `src/components/ui/` | Dialog, Icon, 배지, 공용 클래스(`styles.ts`) | C |
| `src/app/layout.tsx`, `(workspace)/layout.tsx`, `globals.css`, `loading.tsx` | 공유. 변경 시 C·D 합의 (`@theme` 토큰은 D) | 공유 |
| `e2e/`, `src/**/*.test.ts` | 테스트 | 해당 화면·모듈 소유자 |

## 규칙

- 화면은 목업 데이터를 **`@/lib/app`에서만** import 한다. 읽기는 `useDemo()`, 변경은 `actions.*`, 시각은 `useNow()`, 알림은 `notify()`.
- 렌더 중에 `Date.now()`·`localStorage`를 직접 쓰지 않는다 (하이드레이션 불일치·React Compiler 규칙). 저장소는 `useSyncExternalStore`로 서버에서는 `null`을 돌려준다.
- 금액·포인트·검토 기준·정산 계산은 `src/lib/app/rules.ts`(순수 함수)에만 두고 단위 테스트를 붙인다. 화면에서 직접 계산하지 않는다.
- 금액은 micro-USDC **정수**로 다루고 `usdc()`/`parseUsdc()`로 변환한다.
- 팀원 행동(입금·서명·검토)은 `simulate*` 액션으로 흉내 내고, 화면에는 `DemoBar`("Demo" 표시) 안에만 버튼을 둔다.
- 모달은 `components/ui/Dialog`(네이티브 `<dialog>`)만 쓴다. **Next 16은 떠난 페이지를 `<Activity>`로 숨긴 채 DOM에 남긴다** — 모달을 직접 만들면 숨겨질 때 닫지 않아 문서 전체가 클릭 불가(inert)가 된다. `Dialog`가 `useLayoutEffect` cleanup으로 처리한다. 숨겨질 때 지워야 하는 로컬 상태도 같은 방식으로 리셋한다 (S3 참고, `node_modules/next/dist/docs/01-app/02-guides/preserving-ui-state.md`).
- 동적 라우트에서 `useParams`/`usePathname`을 쓰는 컴포넌트는 Suspense 안에 둔다 (`(workspace)/layout.tsx`가 감싼다).
- `(workspace)` 아래 **모든 `page.tsx`에는 `export const instant = false`** 를 둔다. 새 화면 경로를 추가할 때도 같이 넣는다 (아래 "dev 오버레이 Insights 경고").
- 스타일은 Tailwind 유틸리티. 색은 `globals.css`의 `@theme` 토큰(`bg-card`, `bg-subcard`, `border-line`, `text-ink`, `text-ink-muted`, `bg-brand-soft`, `text-brand-ink`, `bg-success-soft` …)만 쓰고 hex를 직접 쓰지 않는다. 버튼·입력은 `components/ui/styles.ts`의 `btn.*`, `input`, `label`.
- 패키지 추가는 C만 머지한다 (`pnpm-lock.yaml` 충돌 방지). 다른 사람은 PR에 필요한 패키지를 적어 요청한다.

## 개발·테스트

```bash
pnpm dev                       # http://localhost:3000 → Connect wallet (목업 지갑)
pnpm lint && pnpm build        # PR 전 필수
pnpm test                      # Vitest: rules.ts 계산 + store.ts 상태 전이(S4→S16)
pnpm exec playwright install chromium   # e2e 최초 1회
pnpm test:e2e                  # Playwright: S1→S16 전체 클릭 흐름 (build 후 3100 포트로 띄움)
```

- 데모 데이터는 브라우저 `localStorage`(`nfrz-demo-state`)에 저장된다. 처음 상태로 돌리려면 사이드바 하단 지갑 메뉴 → **Reset demo data**.
- 시드 구조를 바꾸면 `seed.ts`의 `DEMO_VERSION`을 올린다. 브라우저에 저장된 예전 상태가 자동으로 버려진다.

### 시드 프로젝트 (연결 지갑 = Minji)

단계가 서로 다른 프로젝트가 미리 들어 있어, 처음부터 흐름을 밟지 않아도 각 화면을 바로 확인할 수 있다. My Projects에서 카드의 **Open project**를 누르면 해당 단계 화면으로 간다. 시드가 맞는 상태인지는 `seed.test.ts`가 검증한다.

| 프로젝트 | 단계 | 바로 확인할 화면·상황 |
|---|---|---|
| Business 101 - Team 3 | 초대받음 (미참여) | S4 초대 → 참여 후 S5~S16 전체 흐름. e2e `demo-flow`가 이 프로젝트로 돈다. Junho 태스크는 내 검토 대기, Taewoo는 무임승차자로 시뮬레이션 |
| Marketing 201 - Team 1 | recruiting (내가 팀장) | S5: 2/4 입금, Dohyun 미입금 + 빈자리 1 → "Simulate remaining deposits" |
| Data Science 301 - Team 2 | agreement | S7: 포인트 70/100, Hyerin 태스크 없음 → 검증 경고, Seoyeon의 변경 요청 |
| Design Thinking - Team 5 | signing | S10: 2 of 4 서명, 내 서명 대기 |
| Economics 210 - Team 4 | active (내가 팀장) | S11 보드, S13 Junho의 Literature review 검토 요청, S12 내 Data analysis가 반려되어 재제출 필요 |
| History 150 - Team 6 | cleanup | S14: Dohyun의 Essay draft 인수(Take over) 가능 |
| Statistics 110 - Team 8 | settled | S15·S16: Junho의 인수 보상, Taewoo 미완료분 분배(Unfinished share), 내 정산금 미수령 |

### dev 오버레이 Insights 경고 ("could not validate … instant navigation")

`pnpm dev`에서 프로젝트 화면을 열면 Next.js 개발 오버레이의 **Insights**에 "Next.js could not validate that a segment in your UI has instant navigation. This segment was dropped from rendering."가 뜰 수 있다.

- **앱 오류가 아니다.** dev에서만 보이는 검사 결과이고, 빌드·동작에는 영향이 없다.
- **원인**: Cache Components는 dev에서 각 page가 instant navigation 가능한지 서버 렌더로 검사한다. 지금 목업 데이터는 브라우저(localStorage)에만 있어서, `AppShell`이 서버에서는 "Loading…"만 그리고 page는 그리지 않는다. 그래서 Next가 page를 "렌더링에서 빠졌다"고 보고한다.
- **조치**: `(workspace)` 아래 모든 `page.tsx`에 `export const instant = false`를 넣어 검사에서 제외했다. 레이아웃(`(workspace)/layout.tsx`)에만 넣으면 하위 page 검사는 꺼지지 않는다 (직접 확인함).
- **실연결 후**: 서버에서 데이터를 그릴 수 있게 되면 이 설정을 빼고 검사를 다시 켠다. 참고 `node_modules/next/dist/docs/01-app/03-api-reference/03-file-conventions/02-route-segment-config/instant.md`.
- e2e에서 텍스트·testid로 찾을 때는 숨겨진 Activity 사본과 겹치지 않게 `filter({ visible: true })` 또는 `getByRole`을 쓴다 (`e2e/demo-flow.spec.ts`의 `text()`·`testId()`).

## 실연결로 넘어갈 때

1. 위 "시안 vs INTERFACE" 차이를 팀이 결정하고 `[interface]` PR로 INTERFACE.md·프로그램을 맞춘다.
2. `src/lib/app/store.ts`의 `actions.*`를 `src/lib/solana`의 `NfrzApi` 호출로 바꾸고(목업은 `NEXT_PUBLIC_USE_MOCK=true`일 때만), 오프체인 데이터(업무 스타일·AI 초안·증빙)는 저장 위치를 정한다.
3. `app/layout.tsx`에서 `NfrzProvider`로 감싸고 S1을 실제 지갑 연결로 바꾼다. `@anchor-lang/core`가 브라우저에서 `Buffer`를 요구하면 `buffer` 폴리필을 추가한다.
