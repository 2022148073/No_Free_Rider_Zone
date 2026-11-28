import { describe, expect, it } from "vitest";

import { parseUsdc, USDC, usdc } from "./format";
import {
  agreementReady,
  generateDraft,
  requiredApprovals,
  settlementResults,
  taskValues,
  totalPoints,
} from "./rules";
import { demoMember, JUNHO, ME, SEOYEON, TAEWOO } from "./seed";
import type { Project, Task } from "./types";

let seq = 0;
const id = () => `t${++seq}`;

function task(over: Partial<Task>): Task {
  return {
    id: id(),
    title: "Task",
    description: "",
    criteria: ["done"],
    assignee: null,
    originalAssignee: null,
    points: 25,
    due: "2026-12-01",
    hours: null,
    why: null,
    status: "ready",
    submission: null,
    reviews: [],
    feedback: null,
    doneAt: null,
    approvedBy: [],
    ...over,
  };
}

function project(tasks: Task[] = [], size = 4): Project {
  const people = [ME, JUNHO, SEOYEON, TAEWOO].slice(0, size);
  return {
    id: "p",
    name: "Test",
    description: "",
    leader: JUNHO.wallet,
    depositUnits: 10 * USDC,
    teamSize: size,
    createdAt: 0,
    depositDeadline: 0,
    deadline: Date.UTC(2026, 11, 5),
    cleanupEndsAt: null,
    status: "active",
    members: people.map((p) => demoMember(p)),
    tasks,
    changeRequests: [],
    inviteCode: "x",
    draft: null,
  };
}

describe("format", () => {
  it("parses and prints USDC amounts", () => {
    expect(parseUsdc("10")).toBe(10 * USDC);
    expect(parseUsdc("0.5")).toBe(500_000);
    expect(parseUsdc("1.234")).toBeNull();
    expect(parseUsdc("abc")).toBeNull();
    expect(usdc(10 * USDC)).toBe("10 USDC");
    expect(usdc(3_333_334)).toBe("3.33 USDC");
  });
});

describe("taskValues", () => {
  it("splits the pool by points and always sums to the pool", () => {
    const p = project([task({ points: 34 }), task({ points: 33 }), task({ points: 33 })], 3);
    const values = Object.values(taskValues(p));
    expect(values.reduce((a, b) => a + b, 0)).toBe(30 * USDC);
    expect(Math.max(...values) - Math.min(...values)).toBeLessThanOrEqual(USDC);
  });

  it("gives 10 USDC per 25-point task in a 4-person, 10 USDC team", () => {
    const p = project([task({}), task({}), task({}), task({})]);
    expect(Object.values(taskValues(p))).toEqual([10 * USDC, 10 * USDC, 10 * USDC, 10 * USDC]);
  });
});

describe("requiredApprovals", () => {
  it("needs two thirds of the other members", () => {
    expect(requiredApprovals(project([], 2))).toBe(1);
    expect(requiredApprovals(project([], 3))).toBe(2);
    expect(requiredApprovals(project([], 4))).toBe(2);
  });
});

describe("settlementResults", () => {
  it("pays the takeover reward to whoever finished the task (S15 design case)", () => {
    const p = project([
      task({ assignee: ME.wallet, status: "done" }),
      task({ assignee: JUNHO.wallet, status: "done" }),
      task({ assignee: SEOYEON.wallet, status: "done" }),
      task({ assignee: ME.wallet, originalAssignee: TAEWOO.wallet, status: "done" }),
    ]);
    const r = Object.fromEntries(settlementResults(p).map((x) => [x.name, x]));
    expect(r.Minji.final).toBe(20 * USDC);
    expect(r.Minji.takeover).toBe(10 * USDC);
    expect(r.Junho.final).toBe(10 * USDC);
    expect(r.Taewoo.final).toBe(0);
    expect(r.Taewoo.completion).toBe(0);
  });

  it("splits unfinished work among members who completed their own tasks", () => {
    const p = project([
      task({ assignee: ME.wallet, status: "done" }),
      task({ assignee: JUNHO.wallet, status: "done" }),
      task({ assignee: SEOYEON.wallet, status: "done" }),
      task({ assignee: TAEWOO.wallet, status: "progress" }),
    ]);
    const results = settlementResults(p);
    expect(results.reduce((s, r) => s + r.final, 0)).toBe(40 * USDC);
    expect(results.find((r) => r.name === "Taewoo")?.final).toBe(0);
    expect(results.find((r) => r.name === "Minji")?.redistributed).toBe(3_333_334);
  });
});

describe("generateDraft", () => {
  it.each([3, 4, 5, 6, 7, 8])("creates %i tasks totalling 100 points", (count) => {
    const tasks = generateDraft(project(), { brief: "report and slides", count, approach: "even" }, id);
    expect(tasks).toHaveLength(count);
    expect(totalPoints(tasks)).toBe(100);
  });

  it("gives every member a task with an even split", () => {
    const p = project();
    p.tasks = generateDraft(p, { brief: "report", count: 4, approach: "even" }, id);
    expect(agreementReady(p)).toBe(true);
  });

  it("matches strengths from working styles", () => {
    const tasks = generateDraft(project(), { brief: "written report, slide deck, presentation", count: 4, approach: "strengths" }, id);
    const byTitle = Object.fromEntries(tasks.map((t) => [t.title, t.assignee]));
    expect(byTitle["Research"]).toBe(JUNHO.wallet);
    expect(byTitle["Slide deck"]).toBe(SEOYEON.wallet);
    expect(byTitle["Presentation and rehearsal"]).toBe(TAEWOO.wallet);
  });
});
