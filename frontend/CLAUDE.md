# frontend/ 지침

@AGENTS.md

루트 `CLAUDE.md`와 `docs/INTERFACE.md`를 먼저 읽는다. 여기는 프런트 영역에만 해당하는 규칙이다.

## 현재 상태: 지갑 연결은 실제, 데이터는 목업

S1~S16 화면은 HTML 시안을 그대로 옮겼다. **S1의 지갑 연결은 실제 Solana 지갑**으로 하고(아래 "지갑 연결"), **화면 데이터는 아직 `src/lib/app/`의 목업 저장소**에서 온다. Solana 프로그램은 아직 연결하지 않는다.

**프로그램 v0.2(`docs/INTERFACE.md`)는 이 목업의 규칙을 기준으로 만들었다** (포인트 합 100, 전원 서명, 2/3 승인, 정리 기간·인수, 완료자 정산). 남은 차이는 보증금이 USDC가 아니라 **SOL**이라는 점 등이며, INTERFACE.md "프런트 목업과의 차이" 표에 정리했다. 화면은 아직 `@/lib/app` 목업을 쓰고, 체인 호출(`src/lib/solana/program.ts`)은 미구현이다.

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

## 지갑 연결 (S1)

- `app/layout.tsx` → `components/Providers.tsx` → `@/lib/solana`의 `NfrzProvider`(ConnectionProvider + WalletProvider `autoConnect` + WalletModalProvider). 지갑 오류는 `notify()` 알림으로 보여 준다.
- 지갑은 **Wallet Standard 자동 감지**라 Phantom·Solflare·Backpack 등 브라우저 지갑이 별도 등록 없이 모달에 뜬다. 클러스터는 devnet(`NEXT_PUBLIC_RPC_URL`).
- 화면은 `useWalletConnection()`(`@/lib/solana`)만 쓴다: `address`, `connected`, `connecting`, `walletName`, `openModal()`, `disconnect()`.
- 흐름: **Connect wallet** → 지갑 선택 모달 → 지갑에서 승인 → `actions.connect(주소)`로 세션 시작 → S2. 새로고침하면 마지막 지갑에 자동 재연결된다. 이미 연결돼 있으면 버튼이 "Continue as 7xK2...9fQ"로 바뀐다.
- **Explore with a demo wallet**: 지갑 없이 목업 세션으로 들어간다 (심사·시연용). `NEXT_PUBLIC_DEMO_WALLET=false`면 숨긴다.
- `AppShell`이 실제 지갑 세션을 동기화한다: 지갑 앱에서 계정을 바꾸면 세션 주소도 바뀌고, 지갑 쪽에서 연결을 끊으면 S1로 돌아간다. 사이드바 지갑 메뉴의 Disconnect는 세션과 지갑 연결을 모두 끊는다.
- **표시 이름**: 실제 지갑으로 처음 연결하면 `DisplayNameDialog`(AppShell)가 이름을 받는다. 이름을 정하기 전에는 닫을 수 없다(Disconnect만 가능). 지갑이 Wallet Standard 계정 `label`을 주면 기본값으로 채운다 (`useWalletConnection().accountLabel`; Phantom이 채워 주는지는 미확인). 이름은 지갑 주소별로 `DemoState.profiles`에 저장되고, 같은 지갑은 다시 묻지 않는다. 사이드바·상단 바는 이름 + 짧은 주소를 보여 준다. 데모 지갑은 Minji 고정.
- **목업 모드**(`NEXT_PUBLIC_USE_MOCK=true`)와 데모 지갑: 데이터상 "나"는 어떤 지갑이든 시드의 `ME`(Minji)다. 이름만 세션 이름으로 바뀌고 이 브라우저에만 저장된다.
- **서비스 모드**(`NEXT_PUBLIC_USE_MOCK=false` + 실제 지갑): "나"는 연결된 지갑이다(`ME`가 세션 지갑을 따른다). 시드 프로젝트 없이 시작하고, 지갑 서명 로그인 후 서버의 오프체인 데이터를 불러온다. 이름은 서버(DB)에 저장된다. 아래 "서버·DB·AI".
- **알려진 dev 한계**: `pnpm dev`에서는 지갑 앱 쪽에서 연결을 끊어도 감지되지 않을 수 있다. React StrictMode가 dev에서 effect를 두 번 돌리면서 wallet-adapter의 지갑 이벤트 구독이 해제되는 것으로 보인다. 프로덕션 빌드(`pnpm build && pnpm start`)에서는 정상 동작하는 것을 e2e로 확인했다.

## 개발·테스트

```bash
pnpm dev                       # http://localhost:3000 → Connect wallet (목업 지갑)
pnpm lint && pnpm build        # PR 전 필수
pnpm test                      # Vitest: rules.ts 계산 + store.ts 상태 전이(S4→S16)
pnpm exec playwright install chromium   # e2e 최초 1회
pnpm test:e2e                  # Playwright 전체 (build 후 3100 포트로 띄움)
E2E_BASE_URL=http://localhost:3000 pnpm test:e2e e2e/wallet-connect.spec.ts   # 이미 띄운 서버로 특정 spec만
```

- `e2e/wallet-connect.spec.ts`는 Wallet Standard 규약대로 가짜 지갑("E2E Wallet")을 페이지에 등록해, 확장 프로그램 없이 실제 연결 흐름(모달 → 선택 → 승인/거절 → 재연결 → 끊기)을 검증한다. 나머지 spec은 **Explore with a demo wallet**으로 들어간다.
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

## 서버·DB·AI (서비스 모드)

별도 서버 없이 Next.js Route Handler(`src/app/api/**`)가 서버다. DB는 Supabase PostgreSQL(`db/schema.sql`), AI는 NVIDIA NIM API(OpenAI 호환 Chat Completions, 기본 모델 `nvidia/nemotron-3.5-lightning-30b-a3b` — `openai/gpt-oss-20b`는 2026-11-18 단종).

| 경로 | 내용 |
|---|---|
| `db/schema.sql` | 테이블·트리거·RLS. Supabase SQL Editor에서 실행 (여러 번 실행해도 됨) |
| `src/server/auth/` | `siws.ts` 서명 문장·nonce(일회용, 5분)·ed25519 검증, `session.ts` HMAC 서명 쿠키(12시간) |
| `src/server/repo.ts` | 저장·조회 + 멤버/팀장 권한 확인. 해시는 서버가 `lib/solana/hash.ts`로 다시 계산 |
| `src/server/chain.ts` | `/api/sync` confirm용 온체인 읽기 (트랜잭션 성공 + 계정 해시 일치) |
| `src/server/ai/` | AI 초안: 계약 타입·검증(포인트 합 100 등)·프롬프트·NVIDIA 호출(`provider.ts`, 모델별 기능은 `MODEL_CAPS`)·응답 해석(`parse.ts`). DB 없이 동작 |
| `src/lib/backend/` | 클라이언트 API 호출(`client.ts`), 로그인 상태(`auth.ts`), DTO 타입(`types.ts`) |
| `src/lib/app/service.ts` | 서버 DTO ↔ 화면 타입 변환, AI 요청(팀원은 m1..m6 별칭만) |

- **온체인이 원본인 값**(보증금·상태·마감·멤버·서명·담당자·포인트·제출·승인·환급·정산)은 DB에 저장하지 않고, 서비스 모드 화면은 `program.ts`(NfrzApi)로 읽은 온체인 계정에서 만든다 (`service.ts` `mergeServerProject`). 온체인 계정이 없으면 `chain = null`(미확정), 조회 전이면 `undefined`(로딩) — 기본값으로 상태를 지어내지 않는다. 금액은 lamports(bigint 계산, 표시는 SOL), 온체인 시각은 Unix 초(화면은 ms).
- **트랜잭션 흐름** (`store.ts` "서비스 모드: 온체인 연동"): 오프체인 내용 저장 → 지갑 서명 트랜잭션(시뮬레이션 후 서명) → `/api/sync` 확정 → 온체인 재조회. 15초마다 다시 읽어 팀원의 입금·서명·제출·승인을 반영한다. 서비스 모드에서는 DemoBar(Simulate …)를 숨긴다.
- **확정 검증** (`/api/sync` confirm, `server/txcheck.ts`): 트랜잭션의 프로그램 ID·instruction·대상 PDA·서명자·인자(해시·승인 여부)·실행 결과, 계정의 현재 해시·합의서 버전, 서명 재사용·레코드보다 오래된 트랜잭션 거부. 확정이 실패해도 트랜잭션은 다시 보내지 않고 `pendingSyncs`로 확정만 재시도한다.
- **sync_status**: 해시를 온체인에 올리는 레코드(프로젝트 meta, 태스크 content, 합의서, 제출)는 `draft → pending(tx 보냄) → confirmed(서버가 RPC로 해시 확인)` / `failed(재시도)`. confirmed는 DB 트리거로 수정 불가, 확정 태스크의 수정안은 `pending_*`에 둔다. `/api/sync`가 이 전이를 담당하며 프로그램 연동 단계에서 호출한다.
- **인증**: 클라이언트가 보낸 지갑 주소를 믿지 않는다. 요청자의 지갑은 항상 서명 검증으로 발급한 세션 쿠키에서 얻는다. 지갑을 바꾸면 다시 서명한다.
- **초대 링크**: `/invite/:code` (팀장이 발급, 72시간, 인원-1회). 수락하면 오프체인 멤버(접근 목록)가 된다. 온체인 참여(입금)는 별도.
- **AI 실패 시** 오류만 보여 준다. 로컬 템플릿 결과로 대신하지 않는다 (로컬 규칙은 데모·목업 모드에서만).
- 테스트: `pnpm vitest run src/server` (pglite 메모리 Postgres에 `db/schema.sql`을 적용해 저장·조회·권한·불변을 검증, AI 응답 검증).

## 실연결로 넘어갈 때

1. 위 "시안 vs INTERFACE" 차이를 팀이 결정하고 `[interface]` PR로 INTERFACE.md·프로그램을 맞춘다.
2. `src/lib/app/store.ts`의 `actions.*`를 `src/lib/solana`의 `NfrzApi` 호출로 바꾸고(목업은 `NEXT_PUBLIC_USE_MOCK=true`일 때만), 오프체인 데이터(업무 스타일·AI 초안·증빙)는 저장 위치를 정한다.
3. ~~S1 실제 지갑 연결~~ (완료). 데이터의 "나"를 `ME` 대신 연결된 지갑 주소로 바꾼다. `@anchor-lang/core`가 브라우저에서 `Buffer`를 요구하면 `buffer` 폴리필을 추가한다.
