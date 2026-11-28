// AI 초안 생성: 호출 → 검증 → (실패 시 1회 재요청) → 검증된 결과만 반환. 목업 결과로 대체하지 않는다. 소유자: C
// 요청은 최대 2회(첫 요청 + 재요청 1회), 전체 소요 시간은 TOTAL_BUDGET_MS 안으로 제한한다.
import "server-only";

import type { AiDraftRequest, AiDraftResponse } from "./contract";
import { buildRepairPrompt, buildUserPrompt, draftSchema, SYSTEM_PROMPT } from "./prompt";
import { AiError, aiConfig, callChatJson, type ChatTurn } from "./provider";
import { validateDraftTasks } from "./validate";

/** 라우트 maxDuration(150초)보다 짧게 */
const MAX_TOTAL_MS = 140_000;
/** 남은 시간이 이보다 적으면 재요청하지 않는다 */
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

  // 1차 요청. 빈 응답·잘림·JSON 아님이면 재요청으로 넘어간다 (HTTP·키·타임아웃 오류는 바로 실패)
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

  // 재요청 1회
  const second = await callChatJson(SYSTEM_PROMPT, retry, schema, remaining());
  const rechecked = validateDraftTasks(tasksOf(second.json), req);
  if (rechecked.ok) return { tasks: rechecked.value, model: second.model };

  console.warn(`[ai] draft rejected after retry: ${rechecked.errors.length} rule violations`);
  throw new AiError("AI_BAD_RESPONSE", `AI draft broke the rules: ${rechecked.errors.slice(0, 3).join("; ")}`);
}
