// Minimal tests for AI draft request/response validation. Owner: C
import { describe, expect, it } from "vitest";

import type { AiDraftRequest, AiDraftTask } from "./contract";
import { extractJsonObject, readChatCompletion } from "./parse";
import { validateDraftRequest, validateDraftTasks } from "./validate";

const member = (id: string) => ({ id, good: ["Research"], avoid: [], hours: 6, busyStart: "", busyEnd: "", notes: "" });

const req: AiDraftRequest = {
  project: { name: "Team 3", description: "", brief: "Write a report", deadline: "2026-12-20", today: "2026-12-01" },
  members: [member("m1"), member("m2"), member("m3")] as AiDraftRequest["members"],
  count: 4,
  approach: "even",
};

const task = (memberId: string, points: number, due = "2026-12-15"): AiDraftTask => ({
  title: "Task",
  description: "Do it",
  criteria: ["Done"],
  memberId,
  points,
  hours: 4,
  due,
  why: "Balanced load",
});

const valid = [task("m1", 25), task("m2", 25), task("m3", 25), task("m1", 25)];

describe("validateDraftTasks", () => {
  it("accepts a valid draft", () => {
    expect(validateDraftTasks(valid, req).ok).toBe(true);
  });

  it.each([
    ["points not totaling 100", [task("m1", 30), task("m2", 25), task("m3", 25), task("m1", 25)], /total 100/],
    ["unknown member", [task("m9", 25), task("m2", 25), task("m3", 25), task("m1", 25)], /unknown member/],
    ["member without a task", [task("m1", 25), task("m2", 25), task("m2", 25), task("m1", 25)], /missing: m3/],
    ["due on/after deadline", [task("m1", 25, "2026-12-20"), task("m2", 25), task("m3", 25), task("m1", 25)], /before the project deadline/],
    ["count mismatch", [task("m1", 34), task("m2", 33), task("m3", 33)], /exactly 4 tasks/],
    ["non-integer points", [task("m1", 25.5), task("m2", 24.5), task("m3", 25), task("m1", 25)], /integer 1~100/],
  ])("rejects %s", (_, tasks, message) => {
    const r = validateDraftTasks(tasks, req);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.join("\n")).toMatch(message);
  });
});

describe("validateDraftRequest", () => {
  it("accepts a valid request", () => {
    expect(validateDraftRequest(req).ok).toBe(true);
  });

  it("rejects fewer tasks than members", () => {
    const r = validateDraftRequest({ ...req, count: 2 });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toMatch(/at least the number of members/);
  });

  it("rejects wallet-like member ids and more than 6 members", () => {
    expect(validateDraftRequest({ ...req, members: [member("7xK2mQ4vR8sT3nWc"), member("m2")] }).ok).toBe(false);
    expect(validateDraftRequest({ ...req, count: 8, members: ["m1", "m2", "m3", "m4", "m5", "m6", "m6"].map(member) }).ok).toBe(false);
  });
});

describe("NVIDIA chat completion parsing", () => {
  it("uses message.content only, never reasoning", () => {
    const r = readChatCompletion({ model: "openai/gpt-oss-20b", choices: [{ finish_reason: "stop", message: { content: '{"tasks":[]}', reasoning_content: '{"tasks":["x"]}' } }] });
    expect(r).toEqual({ content: '{"tasks":[]}', finishReason: "stop", model: "openai/gpt-oss-20b" });
    expect(readChatCompletion({ choices: [] }).content).toBe("");
  });

  it("extracts one JSON object from fenced or padded text and rejects invalid JSON", () => {
    expect(extractJsonObject('```json\n{"tasks":[1]}\n```')).toEqual({ tasks: [1] });
    expect(extractJsonObject('Here you go: {"tasks":[]} <|return|>')).toEqual({ tasks: [] });
    expect(extractJsonObject('{"tasks":[{"title":"cut off')).toBeUndefined();
    expect(extractJsonObject("[1,2]")).toBeUndefined();
  });
});
