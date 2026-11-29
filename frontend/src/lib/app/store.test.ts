// Checks guest-mode state transitions in S4 → S16 order (runs in memory under node without localStorage).
import { describe, expect, it, vi } from "vitest";

// This file checks guest-mode behavior (real wallets also use sample data). Service mode is covered by the src/server tests
vi.hoisted(() => {
  process.env.NEXT_PUBLIC_USE_MOCK = "true";
});

import { USDC } from "./format";
import { needsMyReview, settlementResults } from "./rules";
import { ME, SEED_PROJECT_ID, TAEWOO } from "./seed";
import { actions, getDemoState, needsDisplayName, sessionName } from "./store";

const project = () => getDemoState().projects.find((p) => p.id === SEED_PROJECT_ID)!;

describe("demo flow (mock)", () => {
  it("runs the whole project lifecycle", () => {
    actions.reset();
    actions.connect();
    expect(getDemoState().wallet).toBe(ME.wallet);
    expect(getDemoState().invitations).toHaveLength(1);

    // S4 → S5
    actions.joinProject(SEED_PROJECT_ID);
    expect(project().members).toHaveLength(4);
    expect(getDemoState().invitations).toHaveLength(0);

    // S6
    actions.saveWorkingStyle(SEED_PROJECT_ID, { good: ["Writing"], avoid: [], hours: 6, busyStart: "", busyEnd: "", notes: "" });

    // S5 → S7
    actions.startAgreement(SEED_PROJECT_ID);
    expect(project().status).toBe("agreement");

    // S8 → S9 → S7
    actions.generateDraft(SEED_PROJECT_ID, { brief: "written report, slide deck, presentation", count: 4, approach: "strengths" });
    expect(project().draft?.tasks).toHaveLength(4);
    actions.regenerateDraft(SEED_PROJECT_ID, "strengths");
    expect(project().draft?.regenerationsLeft).toBe(1);
    actions.applyDraft(SEED_PROJECT_ID);
    expect(project().tasks).toHaveLength(4);
    expect(project().tasks.find((t) => t.title === "Written report")?.assignee).toBe(ME.wallet);

    // S7 → S10: 2 of 4 already signed
    actions.sendForSignature(SEED_PROJECT_ID);
    expect(project().status).toBe("signing");
    expect(project().members.filter((m) => m.signed)).toHaveLength(2);
    actions.sign(SEED_PROJECT_ID);
    expect(project().status).toBe("signing");
    actions.simulateSignatures(SEED_PROJECT_ID);
    expect(project().status).toBe("active");

    // S11 → S13: Junho's task waits for my review
    const pending = project().tasks.find((t) => needsMyReview(t, ME.wallet))!;
    expect(pending).toBeDefined();
    actions.reviewTask(SEED_PROJECT_ID, pending.id, "approved", "");
    expect(project().tasks.find((t) => t.id === pending.id)?.status).toBe("done");

    // S12: my task
    const mine = project().tasks.find((t) => t.assignee === ME.wallet)!;
    actions.startTask(SEED_PROJECT_ID, mine.id);
    actions.submitTask(SEED_PROJECT_ID, mine.id, { checked: mine.criteria.map((_, i) => i), url: "https://docs.example/report", note: "", fileName: null });
    expect(project().tasks.find((t) => t.id === mine.id)?.status).toBe("review");
    actions.simulateReviews(SEED_PROJECT_ID, mine.id);
    expect(project().tasks.find((t) => t.id === mine.id)?.status).toBe("done");

    // S11 → S14: Taewoo (free rider) did nothing
    actions.endWorkPeriod(SEED_PROJECT_ID);
    expect(project().status).toBe("cleanup");
    const riderTask = project().tasks.find((t) => t.assignee === TAEWOO.wallet)!;
    expect(riderTask.status).toBe("ready");
    actions.takeOver(SEED_PROJECT_ID, riderTask.id);
    const taken = project().tasks.find((t) => t.id === riderTask.id)!;
    expect(taken.assignee).toBe(ME.wallet);
    expect(taken.originalAssignee).toBe(TAEWOO.wallet);
    actions.submitTask(SEED_PROJECT_ID, taken.id, { checked: taken.criteria.map((_, i) => i), url: "https://docs.example/talk", note: "", fileName: null });
    actions.simulateReviews(SEED_PROJECT_ID, taken.id);

    // S14 → S15
    actions.finalizeSettlement(SEED_PROJECT_ID);
    expect(project().status).toBe("settled");
    const results = Object.fromEntries(settlementResults(project()).map((r) => [r.name, r.final]));
    expect(results).toEqual({ Junho: 10 * USDC, Seoyeon: 10 * USDC, Taewoo: 0, Minji: 20 * USDC });

    actions.claim(SEED_PROJECT_ID);
    expect(project().members.find((m) => m.wallet === ME.wallet)?.claimed).toBe(true);
  });

  it("returns to the editor when changes are requested", () => {
    actions.reset();
    actions.joinProject(SEED_PROJECT_ID);
    actions.startAgreement(SEED_PROJECT_ID);
    actions.generateDraft(SEED_PROJECT_ID, { brief: "report", count: 4, approach: "even" });
    actions.applyDraft(SEED_PROJECT_ID);
    actions.sendForSignature(SEED_PROJECT_ID);
    actions.requestChanges(SEED_PROJECT_ID, "Please include source citations.");
    expect(project().status).toBe("agreement");
    expect(project().members.every((m) => !m.signed)).toBe(true);
    expect(project().changeRequests).toHaveLength(1);
  });

  it("rejecting a submission sends it back with feedback", () => {
    actions.reset();
    actions.joinProject(SEED_PROJECT_ID);
    actions.startAgreement(SEED_PROJECT_ID);
    actions.generateDraft(SEED_PROJECT_ID, { brief: "report", count: 4, approach: "even" });
    actions.applyDraft(SEED_PROJECT_ID);
    actions.sendForSignature(SEED_PROJECT_ID);
    actions.sign(SEED_PROJECT_ID);
    actions.simulateSignatures(SEED_PROJECT_ID);
    const pending = project().tasks.find((t) => needsMyReview(t, ME.wallet))!;
    actions.reviewTask(SEED_PROJECT_ID, pending.id, "rejected", "Missing citations");
    const t = project().tasks.find((x) => x.id === pending.id)!;
    expect(t.status).toBe("progress");
    expect(t.feedback).toBe("Missing citations");
    expect(t.reviews).toHaveLength(0);
  });
});

describe("session wallet", () => {
  it("starts a session with a real wallet address or the demo wallet", () => {
    actions.reset();
    actions.connect("RealWa11etAddress1111111111111111111111111");
    expect(getDemoState().wallet).toBe("RealWa11etAddress1111111111111111111111111");
    actions.disconnect();
    expect(getDemoState().wallet).toBeNull();
    actions.connect();
    expect(getDemoState().wallet).toBe(ME.wallet);
  });
});

describe("display name", () => {
  const REAL = "RealWa11etAddress1111111111111111111111111";
  const myNames = () => getDemoState().projects.flatMap((p) => p.members.filter((m) => m.wallet === ME.wallet).map((m) => m.name));

  it("asks a new real wallet for a name and uses it as me", () => {
    actions.reset();
    actions.connect(REAL);
    expect(needsDisplayName(getDemoState())).toBe(true);
    actions.setDisplayName(REAL, "  Cheolwoo  ");
    expect(needsDisplayName(getDemoState())).toBe(false);
    expect(sessionName(getDemoState())).toBe("Cheolwoo");
    expect(new Set(myNames())).toEqual(new Set(["Cheolwoo"]));
    actions.joinProject(SEED_PROJECT_ID);
    expect(project().members.find((m) => m.wallet === ME.wallet)?.name).toBe("Cheolwoo");
  });

  it("remembers the name per wallet and the demo wallet stays Minji", () => {
    actions.reset();
    actions.connect(REAL);
    actions.setDisplayName(REAL, "Cheolwoo");
    actions.disconnect();
    actions.connect();
    expect(needsDisplayName(getDemoState())).toBe(false);
    expect(sessionName(getDemoState())).toBe("Minji");
    expect(new Set(myNames())).toEqual(new Set(["Minji"]));
    actions.connect(REAL);
    expect(needsDisplayName(getDemoState())).toBe(false);
    expect(sessionName(getDemoState())).toBe("Cheolwoo");
  });
});
