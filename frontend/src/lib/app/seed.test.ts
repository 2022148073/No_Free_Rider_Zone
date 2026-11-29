// Checks that the sample projects are in the right state for each stage's screens.
import { describe, expect, it } from "vitest";

import { USDC } from "./format";
import { agreementChecks, agreementReady, canTakeOver, needsMyReview, poolUnits, settlementResults, totalPoints } from "./rules";
import { ME, SEED_IDS, seedState } from "./seed";

const state = seedState(Date.UTC(2026, 10, 28, 9));
const get = (id: string) => state.projects.find((p) => p.id === id)!;

describe("seed projects", () => {
  it("has one project per stage plus the invitation", () => {
    expect(state.projects.map((p) => p.status)).toEqual(["recruiting", "recruiting", "agreement", "signing", "active", "cleanup", "settled"]);
    expect(state.invitations.map((i) => i.projectId)).toEqual([SEED_IDS.invited]);
    expect(get(SEED_IDS.invited).members.some((m) => m.wallet === ME.wallet)).toBe(false);
  });

  it("recruiting: waits for deposits and an open seat", () => {
    const p = get(SEED_IDS.recruiting);
    expect(p.leader).toBe(ME.wallet);
    expect(p.members.filter((m) => m.paid)).toHaveLength(2);
    expect(p.teamSize - p.members.length).toBe(1);
  });

  it("agreement: shows validation warnings and a change request", () => {
    const p = get(SEED_IDS.agreement);
    expect(totalPoints(p.tasks)).toBe(70);
    expect(agreementReady(p)).toBe(false);
    expect(agreementChecks(p).filter((c) => !c.ok).map((c) => c.label)).toEqual(["Points must total 100", "Every member has a task"]);
    expect(p.changeRequests).toHaveLength(1);
  });

  it("signing: 2 of 4 signed and I have not signed", () => {
    const p = get(SEED_IDS.signing);
    expect(p.members.filter((m) => m.signed)).toHaveLength(2);
    expect(p.members.find((m) => m.wallet === ME.wallet)?.signed).toBe(false);
    expect(agreementReady(p)).toBe(true);
  });

  it("active: one review request, one rejected task of mine", () => {
    const p = get(SEED_IDS.active);
    expect(totalPoints(p.tasks)).toBe(100);
    expect(p.tasks.filter((t) => needsMyReview(t, ME.wallet))).toHaveLength(1);
    expect(p.tasks.find((t) => t.assignee === ME.wallet && t.status === "progress")?.feedback).toBeTruthy();
  });

  it("cleanup: one task can be taken over", () => {
    const p = get(SEED_IDS.cleanup);
    expect(p.tasks.filter((t) => canTakeOver(p, t, ME.wallet))).toHaveLength(1);
  });

  it("settled: payouts include a takeover and a redistribution and sum to the pool", () => {
    const p = get(SEED_IDS.settled);
    const results = settlementResults(p);
    expect(results.reduce((s, r) => s + r.final, 0)).toBe(poolUnits(p));
    expect(poolUnits(p)).toBe(40 * USDC);
    const r = Object.fromEntries(results.map((x) => [x.name, x]));
    expect(r.Junho.takeover).toBe(6 * USDC);
    expect(r.Taewoo.final).toBe(0);
    expect(r.Minji.redistributed).toBeGreaterThan(0);
  });
});
