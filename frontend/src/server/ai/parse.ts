// Chat Completions response parsing (pure functions, testable). Owner: C

/** Uses only choices[0].message.content as the final answer. reasoning / reasoning_content are ignored */
export function readChatCompletion(data: unknown): { content: string; finishReason: string | null; model: string | null } {
  const d = (data ?? {}) as { model?: unknown; choices?: { finish_reason?: unknown; message?: { content?: unknown } }[] };
  const choice = Array.isArray(d.choices) ? d.choices[0] : undefined;
  const content = typeof choice?.message?.content === "string" ? choice.message.content : "";
  return {
    content,
    finishReason: typeof choice?.finish_reason === "string" ? choice.finish_reason : null,
    model: typeof d.model === "string" ? d.model : null,
  };
}

/**
 * Extracts one JSON object from the response text. Tolerates code fences, surrounding text and special tokens (e.g. <|return|>).
 * undefined if it is not an object or cannot be parsed.
 */
export function extractJsonObject(text: string): unknown {
  const cleaned = text.replace(/<\|[a-z_]+\|>/g, "").trim();
  const candidates = [cleaned];
  const fenced = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenced) candidates.push(fenced[1].trim());
  const start = cleaned.indexOf("{");
  const end = cleaned.lastIndexOf("}");
  if (start >= 0 && end > start) candidates.push(cleaned.slice(start, end + 1));
  for (const c of candidates) {
    try {
      const v = JSON.parse(c);
      if (v && typeof v === "object" && !Array.isArray(v)) return v;
    } catch {
      // next candidate
    }
  }
  return undefined;
}
