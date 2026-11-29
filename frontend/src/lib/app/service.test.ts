// Minimal checks of the on-chain + off-chain → screen data conversion. Owner: C
import { describe, expect, it } from "vitest";

import type { ProjectDetailDto } from "../backend/types";
import type { ProjectView, TaskView } from "../solana/types";
import { settlementResults, taskValues } from "./rules";
import { mergeServerProject } from "./service";

const A = "A".repeat(43);
const B = "B".repeat(43);
const C = "C".repeat(43);
const PDA = "P".repeat(43);
const SOL = 1_000_000_000n;
const sync = { status: "confirmed" as const, txSignature: null };

const detail: ProjectDetailDto = {
  id: "11111111-1111-4111-8111-111111111111",
  name: "Team 3",
  description: "",
  leader: A,
  onchainProjectId: "7",
  projectPda: PDA,
  metaHash: "00".repeat(32),
  sync,
  members: [
    { wallet: A, displayName: "Minji", role: "leader", joinedAt: "2026-11-29T00:00:00Z" },
    { wallet: B, displayName: "Junho", role: "member", joinedAt: "2026-11-29T00:00:00Z" },
    { wallet: C, displayName: "Seoyeon", role: "member", joinedAt: "2026-11-29T00:00:00Z" },
  ],
  myRole: "leader",
  createdAt: "2026-11-29T00:00:00Z",
  workingStyles: {},
  tasks: [
    { id: "22222222-2222-4222-8222-222222222222", taskIndex: 0, taskPda: "T0".padEnd(43, "x"), title: "Research", description: "d", criteria: ["c"], due: "2026-12-10", hours: 4, why: null, contentHash: "11".repeat(32), sync, startedAt: null, pending: null },
  ],
  draft: null,
  agreement: null,
  changeRequests: [],
  submissions: [],
};

const member = (wallet: string, deposited: bigint, extra: Partial<ProjectView["members"][number]> = {}) => ({
  wallet,
  deposited,
  points: 0,
  taskCount: 0,
  donePoints: 0,
  refunded: 0n,
  signed: false,
  claimed: false,
  settlement: 0n,
  ...extra,
});

const view = (over: Partial<ProjectView>): ProjectView => ({
  address: PDA,
  leader: A,
  projectId: 7n,
  metaHash: "00".repeat(32),
  depositLamports: SOL,
  teamSize: 3,
  status: "Recruiting",
  createdAt: 1_800_000_000,
  depositDeadline: 1_800_100_000,
  deadline: 1_800_600_000,
  cleanupPeriod: 172_800,
  cleanupEndsAt: 0,
  pool: 0n,
  paidOut: 0n,
  taskCount: 0,
  liveTasks: 0,
  totalPoints: 0,
  agreementHash: "00".repeat(32),
  agreementVersion: 0,
  settlementPool: 0n,
  recipients: 0,
  settleAll: false,
  claimedRecipients: 0,
  settlementPaid: 0n,
  members: [member(A, SOL)],
  ...over,
});

const task = (index: number, assignee: string, points: number, over: Partial<TaskView> = {}): TaskView => ({
  address: `T${index}`.padEnd(43, "x"),
  project: PDA,
  index,
  assignee,
  originalAssignee: null,
  points,
  contentHash: "11".repeat(32),
  status: "Todo",
  submissionHash: "00".repeat(32),
  submittedAt: 0,
  approvals: 0,
  rejectCount: 0,
  refunded: 0n,
  doneAt: 0,
  payer: A,
  ...over,
});

describe("mergeServerProject", () => {
  it("without an on-chain account the project is unconfirmed (chain null) and deposits/status are not invented", () => {
    const p = mergeServerProject(undefined, detail, null);
    expect(p.chain).toBeNull();
    expect(p.members.every((m) => !m.paid)).toBe(true);
    expect(p.depositUnits).toBe(0);
    expect(mergeServerProject(undefined, detail, undefined).chain).toBeUndefined(); // not read yet = loading
  });

  it("recruiting: only on-chain depositors are paid, invite-only members are unpaid, seconds → ms", () => {
    const p = mergeServerProject(undefined, detail, view({ members: [member(A, SOL), member(B, SOL)] }));
    expect(p.status).toBe("recruiting");
    expect(p.members.map((m) => [m.name, m.paid])).toEqual([
      ["Minji", true],
      ["Junho", true],
      ["Seoyeon", false],
    ]);
    expect(p.deadline).toBe(1_800_600_000_000);
    expect(p.depositUnits).toBe(1_000_000_000);
  });

  it("active: assignee, points and approvals (bitmask) from chain, title from DB (linked by Task PDA)", () => {
    const v = view({ status: "Active", pool: 3n * SOL, members: [member(A, SOL), member(B, SOL), member(C, SOL)] });
    const p = mergeServerProject(undefined, detail, v, [task(0, B, 60, { status: "InReview", approvals: 0b001, submittedAt: 1_800_200_000 }), task(1, C, 40)]);
    const [t0, t1] = p.tasks;
    expect(t0).toMatchObject({ id: detail.tasks[0].id, title: "Research", assignee: B, points: 60, status: "review" });
    expect(t0.reviews.map((r) => r.reviewer)).toEqual([A]);
    expect(t1.title).toMatch(/details unavailable/);
    expect(taskValues(p)[t0.id]).toBe(Number((3n * SOL * 60n) / 100n));
  });

  it("a task the assignee started (DB started_at) shows as in progress for teammates too", () => {
    const v = view({ status: "Active", pool: 2n * SOL, members: [member(A, SOL), member(B, SOL)] });
    const started = { ...detail, tasks: [{ ...detail.tasks[0], startedAt: "2026-11-29T05:00:00Z" }] };
    expect(mergeServerProject(undefined, detail, v, [task(0, B, 100)]).tasks[0].status).toBe("ready");
    expect(mergeServerProject(undefined, started, v, [task(0, B, 100)]).tasks[0].status).toBe("progress");
  });

  it("settlement: refunds from Task.refunded, settlement from the claim record", () => {
    const v = view({
      status: "Settled",
      pool: 3n * SOL,
      paidOut: 3n * SOL,
      settlementPool: SOL,
      recipients: 2,
      members: [
        member(A, SOL, { points: 30, donePoints: 30, refunded: 900_000_000n, claimed: true, settlement: 500_000_000n }),
        member(B, SOL, { points: 40, donePoints: 40, refunded: 1_200_000_000n }),
        member(C, SOL, { points: 30, donePoints: 0 }),
      ],
    });
    const tasks = [
      task(0, A, 30, { status: "Done", refunded: 900_000_000n }),
      task(1, B, 40, { status: "Done", refunded: 1_200_000_000n }),
      task(2, C, 30),
    ];
    const r = settlementResults(mergeServerProject(undefined, detail, v, tasks));
    expect(r.map((x) => [x.refund, x.redistributed, x.final])).toEqual([
      [900_000_000, 500_000_000, 1_400_000_000],
      [1_200_000_000, 500_000_000, 1_700_000_000], // not claimed yet: expected share floor(1 SOL / 2)
      [0, 0, 0],
    ]);
  });
});
