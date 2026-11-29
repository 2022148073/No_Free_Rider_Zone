// /api/sync confirmation rules: transaction content (program, instruction, PDA, signer, args, result) and permissions. Owner: C
import { describe, expect, it } from "vitest";

import { checkProgramTx, syncActorError, syncExpectation, type Decoder, type NormalizedTx } from "./txcheck";

const PROGRAM = "Prog1111111111111111111111111111111111111111";
const REVIEWER = "Rev11111111111111111111111111111111111111111";
const ASSIGNEE = "Asg11111111111111111111111111111111111111111";
const PROJECT = "Proj111111111111111111111111111111111111111";
const TASK = "Task111111111111111111111111111111111111111";
const OTHER_TASK = "Othr111111111111111111111111111111111111111";

// Test decoder: data[0] = 1 means approve=true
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

describe("review confirmation accepts only the real review transaction", () => {
  it("a successful review_task signed by the reviewer, for the same Task, with the same decision", () => {
    expect(check(tx())).toBeNull();
  });

  it("rejects: failed tx / other program / other Task / missing signature / different decision / older than the record", () => {
    expect(check(tx({ err: { InstructionError: [0, { Custom: 6020 }] } }))).toMatch(/failed/);
    expect(check(tx({}, { programId: "Evil111111111111111111111111111111111111111" }))).toMatch(/No matching/);
    expect(check(tx({}, { accounts: [REVIEWER, PROJECT, OTHER_TASK, ASSIGNEE] }))).toMatch(/No matching/);
    expect(check(tx({ signers: [ASSIGNEE] }))).toMatch(/did not sign/);
    expect(check(tx({}, { data: Uint8Array.from([0]) }))).toMatch(/arguments/);
    expect(check(tx({ blockTime: Math.floor(Date.parse("2026-11-28T00:00:00Z") / 1000) }))).toMatch(/older/);
    expect(check(null)).toMatch(/not found/);
  });
});

describe("sync permissions", () => {
  it("project: leader only; submission and review: their author only; non-members: always rejected", () => {
    expect(syncActorError("project", {}, "x", "member")).toMatch(/leader/);
    expect(syncActorError("project", {}, "x", "leader")).toBeNull();
    expect(syncActorError("submission", { submitter: "a" }, "b", "member")).toMatch(/submitter/);
    expect(syncActorError("review", { reviewer: "a" }, "a", "member")).toBeNull();
    expect(syncActorError("task", {}, "x", null)).toMatch(/not a member/);
  });
});
