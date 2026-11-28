// NfrzApi 목업 자리. 소유자: C
// 화면(S1~S16) 목업은 @/lib/app(store.ts)이 담당한다. 이 파일의 예전 목업(INTERFACE v0.1 모델)은 v0.2 인터페이스로 바뀌며 제거했다.
// NEXT_PUBLIC_USE_MOCK=true일 때 useNfrz().api가 이 stub을 쓴다 — 화면은 useNfrz().api를 아직 쓰지 않는다.

import { unimplementedApi } from "./program";
import type { NfrzApi } from "./types";

export function createMockApi(wallet: string | null): NfrzApi {
  void wallet;
  return unimplementedApi("Mock API는 @/lib/app 목업 저장소를 사용합니다.");
}
