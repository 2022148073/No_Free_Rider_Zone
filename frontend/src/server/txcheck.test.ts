// /api/sync 확정 검증 규칙: 트랜잭션 내용(프로그램·instruction·PDA·서명자·인자·실행 결과)과 권한. 소유자: C
import { describe, expect, it } from "vitest";

import { checkProgramTx, syncActorError, syncExpectation, type Decoder, type NormalizedTx } from "./txcheck";

const PROGRAM = "Prog1111111111111111111111111111111111111111";
const REVIEWER = "Rev11111111111111111111111111111111111111111";
const ASSIGNEE = "Asg11111111111111111111111111111111111111111";
const PROJECT = "Proj111111111111111111111111111111111111111";
const TASK = "Task111111111111111111111111111111111111111";
const OTHER_TASK = "Othr111111111111111111111111111111111111111";

// 테스트용 디코더: data[0] = 1이면 approve=true
const decode: Decoder = (d) => ({ name: "review_task", data: { approve: d[0] === 1 } });
const reviewRow = { reviewer: REVIEWER, task_pda: TASK, decision: "approved", created_at: "2026-11-29T00:00:00Z" };
const tx = (over: Partial<NormalizedTx> = {}, ixOver: Partial<NormalizedTx["instructions"][number]> = {}): NormalizedTx => ({
  err: null,
  blockTime: Math.floor(Date.parse("2026-11-29T00:01:00Z") / 1000),
  signers: [REVIEWER],
  instructions: [{ programId: PROGRAM, accounts: [REVIEWER, PROJECT, TASK, ASSIGNEE], data: Uint8Array.from([1]), ...ixOver }],
  ...over,
});
const check = (t: NormalizedTx | null, row = reviewRow) => checkProgramTx(t, PROGRAM, syncExpectation("review", row), decode);

describe("review 확정은 실제 검토 트랜잭션만 인정한다", () => {
  it("검토자가 서명한, 같은 Task에 대한, 같은 결정의 성공한 review_task", () => {
    expect(check(tx())).toBeNull();
  });

  it("거부: 실패한 트랜잭션 / 다른 프로그램 / 다른 Task / 서명 없음 / 결정 불일치 / 레코드보다 오래됨", () => {
    expect(check(tx({ err: { InstructionError: [0, { Custom: 6020 }] } }))).toMatch(/failed/);
    expect(check(tx({}, { programId: "Evil111111111111111111111111111111111111111" }))).toMatch(/No matching/);
    expect(check(tx({}, { accounts: [REVIEWER, PROJECT, OTHER_TASK, ASSIGNEE] }))).toMatch(/No matching/);
    expect(check(tx({ signers: [ASSIGNEE] }))).toMatch(/did not sign/);
    expect(check(tx({}, { data: Uint8Array.from([0]) }))).toMatch(/arguments/);
    expect(check(tx({ blockTime: Math.floor(Date.parse("2026-11-28T00:00:00Z") / 1000) }))).toMatch(/older/);
    expect(check(null)).toMatch(/not found/);
  });
});

describe("동기화 권한", () => {
  it("프로젝트는 팀장만, 제출·검토는 작성자 본인만, 멤버가 아니면 모두 거부", () => {
    expect(syncActorError("project", {}, "x", "member")).toMatch(/leader/);
    expect(syncActorError("project", {}, "x", "leader")).toBeNull();
    expect(syncActorError("submission", { submitter: "a" }, "b", "member")).toMatch(/submitter/);
    expect(syncActorError("review", { reviewer: "a" }, "a", "member")).toBeNull();
    expect(syncActorError("task", {}, "x", null)).toMatch(/not a member/);
  });
});
