# frontend/ 지침

@AGENTS.md

루트 `CLAUDE.md`와 `docs/INTERFACE.md`를 먼저 읽는다. 여기는 프런트 영역에만 해당하는 규칙이다.

## 스택

Next.js 16 (App Router, Cache Components 활성화), React 19, Tailwind CSS 4, TypeScript, pnpm.
Solana: `@solana/web3.js` **1.x**, `@solana/wallet-adapter-react`(+ `-react-ui`), `@anchor-lang/core` 1.2.x.
- `@anchor-lang/core`가 web3.js 1.x에 의존하므로 web3.js 2.x/`@solana/kit`으로 올리지 않는다.
- `@coral-xyz/anchor`는 Anchor 1.0에서 이름이 바뀐 옛 패키지다. 쓰지 않는다.
- 지갑은 Wallet Standard 자동 감지(Phantom, Solflare, Backpack 등). 지갑별 어댑터 패키지를 추가하지 않는다.

## 구조와 소유

| 경로 | 내용 | 소유 |
|---|---|---|
| `src/lib/solana/` | 체인 접근 계층 (config, types, errors, format, pda, program, mock, wallet) | C (`types.ts`, `mock.ts`는 공유 ★) |
| `src/lib/solana/idl/` | `anchor build` 산출물 복사본. 직접 수정 금지 | A가 스크립트로 갱신 |
| `src/app/page.tsx` | Home (소개, 4단계 안내) | C |
| `src/app/projects/page.tsx` | 내 프로젝트 목록 | C |
| `src/app/projects/new/` | 프로젝트 생성 | C |
| `src/app/projects/[address]/page.tsx` | 상세: 멤버·보증금 현황, 참여·확정·시작·정산·수령 | C |
| `src/app/projects/[address]/tasks/` | 태스크 보드: 배분, 제출, 검토 | D |
| `src/components/ui/` | 공용 UI (SiteHeader, 버튼, 토스트) | C |
| `src/components/project/` | 프로젝트 카드, 상태 배지, 진행률 | D |
| `src/components/task/` | 태스크 카드, 컬럼, 제출·검토 모달 | D |
| `public/` | 이미지·아이콘 | D |
| `src/app/layout.tsx`, `globals.css`, `loading.tsx` | 공유. 변경 시 C·D 합의 (`@theme` 토큰은 D) | 공유 |

`[address]`는 Project PDA 주소(base58)다.

## 규칙

- 페이지·컴포넌트는 체인 관련 코드를 **`@/lib/solana`에서만** import 한다. `@solana/*`, `@anchor-lang/*`를 직접 쓰지 않는다.
- 체인 호출은 `const { wallet, api } = useNfrz()`의 `api`(`NfrzApi`)로만 한다. 새 호출이 필요하면 C에게 `NfrzApi`에 메서드 추가를 요청한다 (프로그램 변경이면 §5 절차).
- 금액은 항상 lamports **`bigint`**로 다루고 `format.ts`의 `lamportsToSol`/`solToLamports`로 변환한다. `Number`로 계산하지 않는다.
- 문자열 입력은 `utf8Length()`로 `NFR_LIMITS`의 바이트 상한을 미리 검사한다 (한글 1자 = 3바이트).
- 에러는 `NfrzError`의 `code`로 분기하고, 사용자 문구는 `errorMessage(e)`를 쓴다.
- 트랜잭션 성공 후에는 서명으로 `explorerUrl("tx", sig)` 링크를 보여 준다 (데모에서 온체인임을 보여 주기 위함).
- 지갑·브라우저 API를 쓰는 컴포넌트는 `"use client"`. 동적 라우트의 `useParams`는 루트 `loading.tsx`의 Suspense 경계 덕분에 동작한다. 새 최상위 레이아웃을 만들면 Suspense 경계를 유지한다.
- `usePathname`/`useSearchParams`를 레이아웃 공용 컴포넌트에서 쓰면 `<Suspense>`로 감싼다. 안 그러면 동적 라우트 빌드가 실패한다.
- 스타일은 Tailwind 유틸리티. 색은 `globals.css`의 `@theme` 토큰(`bg-canvas`, `bg-surface`, `border-line`, `text-ink`, `text-ink-muted`, `bg-brand`, `text-danger` …)만 쓰고 hex를 직접 쓰지 않는다. 토큰 추가는 D.
- 패키지 추가는 C만 머지한다 (`pnpm-lock.yaml` 충돌 방지). 다른 사람은 PR에 필요한 패키지를 적어 요청한다.

## 개발

```bash
cp .env.example .env.local   # 기본값 NEXT_PUBLIC_USE_MOCK=true → 프로그램 없이 목업으로 동작
pnpm dev
pnpm lint && pnpm build      # PR 전 필수
```

`NEXT_PUBLIC_USE_MOCK`은 **데이터(api)만** 목업으로 바꾼다. 지갑 연결은 항상 실제 지갑(devnet)으로 한다.
목업(`src/lib/solana/mock.ts`)에는 프로젝트 4개가 있고, 연결한 지갑이 팀장·팀원·비멤버·완료자 역할로 들어간다 (파일 상단 주석 참고). 새로고침하면 초기화된다.
프로그램이 devnet에 배포되고 C가 `program.ts`를 구현하면 `.env.local`에서 `NEXT_PUBLIC_USE_MOCK=false`로 바꿔 실제 체인과 연결한다.

**알려진 위험 (C가 첫날 확인):** `@anchor-lang/core`·web3.js 1.x는 브라우저에서 `Buffer`를 쓴다. 실연결 시 `Buffer is not defined`가 나면 `buffer` 패키지 폴리필을 `wallet.tsx` 상단에 추가한다.
