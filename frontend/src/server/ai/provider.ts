// NVIDIA NIM API calls (OpenAI-compatible Chat Completions, raw fetch, no extra packages). Server only. Owner: C
// Env: NVIDIA_API_KEY (required), NVIDIA_BASE_URL, AI_MODEL, AI_EFFORT, AI_TIMEOUT_MS. Keys and full prompts are never logged.
import "server-only";

import type { AiErrorCode } from "./contract";
import { extractJsonObject, readChatCompletion } from "./parse";

export const DEFAULT_BASE_URL = "https://integrate.api.nvidia.com/v1";
/**
 * Default model. openai/gpt-oss-20b reached end of life on 2026-11-18 (HTTP 410), so a small MoE model of the same class is used instead.
 * build.nvidia.com/nvidia/nemotron-3.5-lightning-30b-a3b/apireference
 */
export const DEFAULT_AI_MODEL = "nvidia/nemotron-3.5-lightning-30b-a3b";

/**
 * Per-model capabilities. Only what the NVIDIA API reference documents is enabled. response_format is not documented for these models (their schema rejects extra fields), so it is not sent.
 * - reasoning "effort": reasoning_effort (low|medium|high) — gpt-oss (max_tokens up to 4096)
 * - reasoning "nemotron": chat_template_kwargs.enable_thinking + reasoning_budget — Nemotron 3.5 (max_tokens up to 32768)
 * Models not listed get no reasoning options; JSON comes from the prompt + server validation.
 */
interface ModelCaps {
  reasoning: "effort" | "nemotron" | "none";
  /** Whether OpenAI-style response_format json_schema is supported */
  jsonSchema: boolean;
  maxTokens: number;
}
const MODEL_CAPS: { match: RegExp; caps: ModelCaps }[] = [
  { match: /^openai\/gpt-oss-/, caps: { reasoning: "effort", jsonSchema: false, maxTokens: 4096 } },
  { match: /^nvidia\/nemotron-3\.5-/, caps: { reasoning: "nemotron", jsonSchema: false, maxTokens: 12_000 } },
];
const DEFAULT_CAPS: ModelCaps = { reasoning: "none", jsonSchema: false, maxTokens: 4096 };

/** AI_EFFORT → Nemotron reasoning settings. low = reasoning off (fastest) */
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

/** HTTP status → error code and message. Never uses request content from the response body */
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
 * Chat Completions (stream: false) request → JSON object from choices[0].message.content.
 * reasoning / reasoning_content is never used as the final answer.
 * Throws AiError: timeout → AI_TIMEOUT, key/model → AI_NOT_CONFIGURED, 429 → RATE_LIMITED, other HTTP → AI_UPSTREAM,
 * empty, truncated or non-JSON → AI_BAD_RESPONSE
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

  // Models without structured output get the schema appended to the system prompt and answer JSON only (validate.ts checks the result)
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
    // Reasoning (reasoning_content) is not used in the answer, so keep the budget small to save time and tokens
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
    // Log only the status code and error title (no request content or keys)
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
