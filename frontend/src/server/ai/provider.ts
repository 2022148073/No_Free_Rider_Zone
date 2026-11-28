// NVIDIA NIM API 호출 (OpenAI 호환 Chat Completions, raw fetch, 패키지 추가 없음). 서버 전용. 소유자: C
// 환경변수: NVIDIA_API_KEY(필수), NVIDIA_BASE_URL, AI_MODEL, AI_EFFORT, AI_TIMEOUT_MS. 키·프롬프트 전문은 로그에 남기지 않는다.
import "server-only";

import type { AiErrorCode } from "./contract";
import { extractJsonObject, readChatCompletion } from "./parse";

export const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
/**
 * 기본 모델. openai/gpt-oss-20b는 2026-11-18 단종(HTTP 410)되어 같은 급의 소형 MoE 모델로 바꿨다.
 * build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference
 */
export const DEFAULT_AI_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";

/**
 * 모델별 기능. NVIDIA API 레퍼런스에 문서화된 것만 켠다. response_format은 아래 모델 문서에 없어(스키마가 추가 필드 불허) 보내지 않는다.
 * - reasoning "effort": reasoning_effort(low|medium|high) — gpt-oss (max_tokens 상한 4096)
 * - reasoning "nemotron": chat_template_kwargs.enable_thinking + reasoning_budget — Nemotron 3.5 (max_tokens 상한 32768)
 * 목록에 없는 모델은 추론 옵션 없이 프롬프트 + 서버 검증으로 JSON을 받는다.
 */
interface ModelCaps {
  reasoning: "effort" | "nemotron" | "none";
  /** OpenAI 형식 response_format: json_schema 지원 여부 */
  jsonSchema: boolean;
  maxTokens: number;
}
const MODEL_CAPS: { match: RegExp; caps: ModelCaps }[] = [
  { match: /^openai\/gpt-oss-/, caps: { reasoning: "effort", jsonSchema: false, maxTokens: 4096 } },
  { match: /^nvidia\/nemotron-3\.5-/, caps: { reasoning: "nemotron", jsonSchema: false, maxTokens: 12_000 } },
];
const DEFAULT_CAPS: ModelCaps = { reasoning: "none", jsonSchema: false, maxTokens: 4096 };

/** AI_EFFORT → Nemotron 추론 설정. low = 추론 끔(가장 빠름) */
const NEMOTRON_BUDGET = { medium: 1024, high: 4096 } as const;

export function modelCaps(model: string): ModelCaps {
  return MODEL_CAPS.find((m) => m.match.test(model))?.caps ?? DEFAULT_CAPS;
}

export class AiError extends Error {
  constructor(
    readonly code: AiErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "AiError";
  }
}

export function aiConfigured(): boolean {
  return !!process.env.NVIDIA_API_KEY;
}

/** AI_EFFORT(low|medium|high|xhigh|max) → NVIDIA reasoning_effort(low|medium|high) */
function effort(v: string | undefined): "low" | "medium" | "high" {
  if (v === "low" || v === "medium" || v === "high") return v;
  if (v === "xhigh" || v === "max") return "high";
  return "medium";
}

export function aiConfig() {
  const timeout = Number(process.env.AI_TIMEOUT_MS);
  return {
    apiKey: process.env.NVIDIA_API_KEY ?? "",
    baseUrl: (process.env.NVIDIA_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, ""),
    model: process.env.AI_MODEL || DEFAULT_AI_MODEL,
    effort: effort(process.env.AI_EFFORT),
    timeoutMs: Number.isFinite(timeout) && timeout > 0 ? timeout : 60_000,
  };
}

export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** HTTP 상태 → 오류 코드·메시지. 응답 본문의 요청 내용은 쓰지 않는다 */
function httpError(status: number, model: string): AiError {
  if (status === 401 || status === 403) return new AiError("AI_NOT_CONFIGURED", `The AI provider rejected the API key (HTTP ${status}). Check NVIDIA_API_KEY.`);
  if (status === 404) return new AiError("AI_NOT_CONFIGURED", `AI model "${model}" was not found (HTTP 404). Check AI_MODEL.`);
  if (status === 410) return new AiError("AI_NOT_CONFIGURED", `AI model "${model}" has been retired by the provider (HTTP 410). Set AI_MODEL to an available model.`);
  if (status === 429) return new AiError("RATE_LIMITED", "The AI provider is rate limiting requests. Try again in a minute.");
  if (status === 202) return new AiError("AI_TIMEOUT", "The AI provider queued the request and did not finish in time. Try again.");
  if (status === 400 || status === 422) return new AiError("AI_UPSTREAM", `The AI provider rejected the request (HTTP ${status}).`);
  return new AiError("AI_UPSTREAM", `AI service error (HTTP ${status}).`);
}

/**
 * Chat Completions(stream: false) 요청 → choices[0].message.content의 JSON 객체.
 * reasoning/reasoning_content는 최종 응답으로 쓰지 않는다.
 * 실패 시 AiError: 타임아웃 → AI_TIMEOUT, 키·모델 → AI_NOT_CONFIGURED, 429 → RATE_LIMITED, 그 밖의 HTTP → AI_UPSTREAM,
 * 빈 응답·잘림·JSON 아님 → AI_BAD_RESPONSE
 */
export async function callChatJson(
  system: string,
  messages: ChatTurn[],
  schema: object,
  timeoutMs?: number,
): Promise<{ json: unknown; text: string; model: string }> {
  const cfg = aiConfig();
  if (!cfg.apiKey) throw new AiError("AI_NOT_CONFIGURED", "AI service is not configured");
  const caps = modelCaps(cfg.model);
  const limit = Math.min(cfg.timeoutMs, timeoutMs ?? cfg.timeoutMs);

  // 구조화 출력을 지원하지 않는 모델은 스키마를 시스템 프롬프트에 붙여 JSON만 답하게 한다 (결과는 validate.ts가 검증)
  const systemText = caps.jsonSchema
    ? system
    : `${system}\n\nOutput format: reply with one JSON object only — no markdown, no code fences, no text before or after it. It must match this JSON Schema:\n${JSON.stringify(schema)}`;
  const body: Record<string, unknown> = {
    model: cfg.model,
    messages: [{ role: "system", content: systemText }, ...messages],
    stream: false,
    max_tokens: caps.maxTokens,
    temperature: 0.4,
  };
  if (caps.reasoning === "effort") body.reasoning_effort = cfg.effort;
  if (caps.reasoning === "nemotron") {
    // 추론(reasoning_content)은 최종 응답에 쓰지 않으므로 예산을 작게 잡아 시간·토큰을 아낀다
    if (cfg.effort === "low") body.chat_template_kwargs = { enable_thinking: false };
    else body.reasoning_budget = NEMOTRON_BUDGET[cfg.effort];
  }
  if (caps.jsonSchema) body.response_format = { type: "json_schema", json_schema: { name: "task_draft", schema, strict: true } };

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), limit);
  let res: Response;
  let data: unknown;
  try {
    res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", accept: "application/json", authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify(body),
      signal: controller.signal,
      cache: "no-store",
    });
    data = await res.json().catch(() => null);
  } catch (e) {
    if (controller.signal.aborted) throw new AiError("AI_TIMEOUT", `AI request timed out after ${limit} ms`);
    throw new AiError("AI_UPSTREAM", `AI request failed: ${e instanceof Error ? e.message : "network error"}`);
  } finally {
    clearTimeout(timer);
  }

  if (!res.ok || res.status === 202) {
    // 상태 코드와 오류 제목만 남긴다 (요청 내용·키 제외)
    const title = (data as { title?: unknown; error?: { type?: unknown } } | null)?.title ?? (data as { error?: { type?: unknown } } | null)?.error?.type ?? "";
    console.warn(`[ai] upstream ${res.status} ${typeof title === "string" ? title.slice(0, 80) : ""}`);
    throw httpError(res.status, cfg.model);
  }
  if (!data) throw new AiError("AI_BAD_RESPONSE", "AI service returned a response that was not JSON");

  const { content, finishReason, model } = readChatCompletion(data);
  if (finishReason === "length") throw new AiError("AI_BAD_RESPONSE", "AI response was cut off (token limit reached)");
  if (!content.trim()) throw new AiError("AI_BAD_RESPONSE", "AI returned an empty response");
  const json = extractJsonObject(content);
  if (json === undefined) throw new AiError("AI_BAD_RESPONSE", "AI response was not valid JSON");
  return { json, text: content, model: model ?? cfg.model };
}
