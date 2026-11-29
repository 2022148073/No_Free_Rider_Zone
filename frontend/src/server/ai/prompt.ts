// AI draft prompts and output schema. Members appear only as aliases (m1–m6). Owner: C

import { AI_LIMITS, type AiDraftRequest } from "./contract";
import { dayBefore } from "./validate";

/** Fixed system prompt (no per-request values → cache friendly) */
export const SYSTEM_PROMPT = `You plan university team projects for a deposit-based accountability app.
Team members are identified only by aliases (m1, m2, ...). You never learn their names.

Produce a task breakdown that the team will review, edit, and vote on. It is a draft, not a decision.

Hard rules (the output is rejected if any is broken):
- Return exactly the requested number of tasks.
- Each task's points is a whole number from 1 to 100, and all points sum to exactly ${AI_LIMITS.totalPoints}. Points represent the share of work (and of the deposit refunded on approval), so size them by effort.
- Assign every task to one of the given member aliases, and give every member at least one task.
- Each due date is between "today" and the last allowed due date (inclusive), and must be before the project deadline.
- Each task has 1 to ${AI_LIMITS.criteriaMax} concrete, checkable completion criteria that a teammate can verify from the submitted work.
- "hours" is a realistic estimate of work hours for that task.
- "why" is one short sentence explaining why this member got this task (refer to them as "this member", not by alias).

Assignment approach:
- "even": balance total points across members as evenly as possible; working styles are secondary.
- "strengths": prefer each member's "good" roles, avoid their "avoid" roles, give fewer points to members with fewer available hours, and keep balance reasonable.
In both approaches, do not set a member's due dates inside their unavailable period, and respect their notes when sensible.

Write titles, descriptions, criteria, and reasons in the same language as the project brief.`;

/** User message (request data). Aliases and working styles only, no wallets or names */
export function buildUserPrompt(req: AiDraftRequest): string {
  const data = {
    project: {
      name: req.project.name,
      description: req.project.description,
      goalsAndRequirements: req.project.brief,
      today: req.project.today,
      deadline: req.project.deadline,
      lastAllowedDueDate: dayBefore(req.project.deadline),
    },
    taskCount: req.count,
    approach: req.approach,
    members: req.members.map((m) => ({
      alias: m.id,
      goodAt: m.good,
      avoid: m.avoid,
      hoursPerWeek: m.hours,
      unavailable: m.busyStart || m.busyEnd ? { from: m.busyStart || null, to: m.busyEnd || null } : null,
      notes: m.notes || null,
    })),
  };
  return `Create the task draft for this project.\n\n${JSON.stringify(data, null, 2)}`;
}

/** Retry message after validation failed */
export function buildRepairPrompt(errors: string[], req: AiDraftRequest): string {
  return `The draft broke these rules:\n${errors.map((e) => `- ${e}`).join("\n")}\n\nReturn a corrected draft with exactly ${req.count} tasks whose points sum to ${AI_LIMITS.totalPoints}, every member (${req.members
    .map((m) => m.id)
    .join(", ")}) assigned at least one task, and every due date between ${req.project.today} and ${dayBefore(req.project.deadline)}.`;
}

/** Output JSON schema (response_format for models with structured output, otherwise appended to the prompt). Number and length limits are checked by validate.ts */
export function draftSchema(memberIds: string[]) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["tasks"],
    properties: {
      tasks: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["title", "description", "criteria", "memberId", "points", "hours", "due", "why"],
          properties: {
            title: { type: "string" },
            description: { type: "string" },
            criteria: { type: "array", items: { type: "string" } },
            memberId: { type: "string", enum: memberIds },
            points: { type: "integer" },
            hours: { type: "number" },
            due: { type: "string", format: "date" },
            why: { type: "string" },
          },
        },
      },
    },
  };
}
