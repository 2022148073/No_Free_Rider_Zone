## 무엇을
<!-- 한두 줄 -->

## 체크리스트
- [ ] 브랜치 이름 `<type>/<area>-<설명>`, PR 제목 Conventional Commits
- [ ] 내 소유 파일만 수정했다 (아니라면 해당 소유자를 리뷰어로 지정)
- [ ] `[interface]` 변경이면 INTERFACE.md + 프로그램 공유 파일 + types.ts + mock.ts (+ idl/)를 함께 수정했다
- [ ] `state-breaking` (Project/Task 필드 순서·크기 변경) 여부: 예 / 아니오
- [ ] 프로그램: `cargo check` + `cargo test --lib` 통과 (가능하면 LiteSVM 시나리오도)
- [ ] 프런트: `pnpm lint && pnpm build` 통과

## 스크린샷 / 테스트 결과
