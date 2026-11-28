// 실제 Anchor 클라이언트 구현. 소유자: C
//
// TODO(C): idl/no_free_rider.json(v0.2)이 동기화되어 있다. 아래 순서로 구현한다 (docs/INTERFACE.md).
//   1. import idl from "./idl/no_free_rider.json";
//      import type { NoFreeRider } from "./idl/no_free_rider";
//   2. const program = new Program<NoFreeRider>(idl, new AnchorProvider(connection, wallet, {}));
//      (`@anchor-lang/core`에서 import. 구 `@coral-xyz/anchor` 금지)
//   3. 조회: program.account.project.fetch / .all(), program.account.task.all([{ memcmp: { offset: 8, bytes } }])
//      → BN은 bigint로, 시각은 number로, enum 객체({ active: {} })는 "Active" 문자열로 변환해 types.ts 형태로 반환
//   4. 변경: program.methods.<ix>(...args).accounts({...}).rpc() → signature 반환.
//      PDA는 pda.ts. createTask의 task 주소는 taskPda(project, project.taskCount) — IDL에 task PDA seed가 없으므로 직접 넘긴다.
//      해시 인자(meta/content/agreement/submission)는 hash.ts로 만든다.
//   5. 에러: AnchorError면 error.errorCode.code(NfrError 이름)로 NfrzError를 만든다.
//      지갑 거절은 "UserRejected", 지갑 없음은 "WalletNotConnected".
//
// 그 전까지는 NEXT_PUBLIC_USE_MOCK=true로 개발한다.

import type { AnchorWallet } from "@solana/wallet-adapter-react";
import type { Connection } from "@solana/web3.js";

import { NfrzError } from "./errors";
import type { NfrzApi } from "./types";

/** NfrzApi의 모든 메서드 이름 (stub 생성용) */
export const NFRZ_API_METHODS = [
  "getProject",
  "listMyProjects",
  "listTasks",
  "createProject",
  "joinProject",
  "lockMembers",
  "createTask",
  "updateTask",
  "removeTask",
  "proposeAgreement",
  "signAgreement",
  "requestChanges",
  "submitTask",
  "reviewTask",
  "endWorkPeriod",
  "takeOverTask",
  "settleProject",
  "claimSettlement",
] as const satisfies readonly (keyof NfrzApi)[];

/** 모든 메서드가 `message`로 실패하는 API (미구현 단계용) */
export function unimplementedApi(message: string): NfrzApi {
  const fail = async (): Promise<never> => {
    throw new NfrzError("Unknown", message);
  };
  return Object.fromEntries(NFRZ_API_METHODS.map((m) => [m, fail])) as unknown as NfrzApi;
}

export function createProgramApi(connection: Connection, wallet: AnchorWallet | null): NfrzApi {
  void connection;
  void wallet;
  return unimplementedApi("program.ts가 아직 구현되지 않았습니다. 화면은 @/lib/app 목업으로 동작합니다.");
}
