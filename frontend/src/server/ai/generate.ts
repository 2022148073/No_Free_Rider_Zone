// AI draft generation: call → validate → (retry once on failure) → return only validated results. Never replaced with a template. Owner: C
// At most 2 requests (first + one retry); total time is capped at MAX_TOTAL_MS.
import "server-only";

import type { AiDraftRequest, AiDraftResponse } from "./contract";
import { buildRepairPrompt, buildUserPrompt, draftSchema, SYSTEM_PROMPT } from "./prompt";
import { AiError, aiConfig, callChatJson, type ChatTurn } from "./provider";
import { validateDraftTasks } from "./validate";

/** Shorter than the route's maxDuration (150 s) */
const MAX_TOTAL_MS = 140_000;
/** Do not retry with less time than this left */
const MIN_ATTEMPT_MS = 5_000;

function tasksOf(json: unknown): unknown {
  return typeof json === "object" && json !== null ? (json as { tasks?: unknown }).tasks : undefined;
}

export async function generateAiDraft(req: AiDraftRequest): Promise<AiDraftResponse> {
  const schema = draftSchema(req.members.map((m) => m.id));
  const userPrompt = buildUserPrompt(req);
  const deadline = Date.now() + Math.min(MAX_TOTAL_MS, 2 * aiConfig().timeoutMs);
  const remaining = () => {
    const ms = deadline - Date.now();
    if (ms < MIN_ATTEMPT_MS) throw new AiError("AI_TIMEOUT", "AI draft took too long. Try again.");
    return ms;
  };

  // First request. Empty, truncated or non-JSON answers go to the retry (HTTP, key and timeout errors fail immediately)
  let retry: ChatTurn[];
  try {
    const first = await callChatJson(SYSTEM_PROMPT, [{ role: "user", content: userPrompt }], schema, remaining());
    const checked = validateDraftTasks(tasksOf(first.json), req);
    if (checked.ok) return { tasks: checked.value, model: first.model };
    retry = [
      { role: "user", content: userPrompt },
      { role: "assistant", content: JSON.stringify(first.json) },
      { role: "user", content: buildRepairPrompt(checked.errors, req) },
    ];
  } catch (e) {
    if (!(e instanceof AiError) || e.code !== "AI_BAD_RESPONSE") throw e;
    retry = [{ role: "user", content: `${userPrompt}\n\nYour previous reply could not be used (${e.message}). Reply with the JSON object only and keep descriptions short.` }];
  }

  // One retry
  const second = await callChatJson(SYSTEM_PROMPT, retry, schema, remaining());
  const rechecked = validateDraftTasks(tasksOf(second.json), req);
  if (rechecked.ok) return { tasks: rechecked.value, model: second.model };

  console.warn(`[ai] draft rejected after retry: ${rechecked.errors.length} rule violations`);
  throw new AiError("AI_BAD_RESPONSE", `AI draft broke the rules: ${rechecked.errors.slice(0, 3).join("; ")}`);
}
