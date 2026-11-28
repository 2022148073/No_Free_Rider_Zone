// Chat Completions 응답 해석 (순수 함수, 테스트 가능). 소유자: C

/** choices[0].message.content만 최종 응답으로 쓴다. reasoning / reasoning_content는 무시한다 */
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
 * 응답 텍스트에서 JSON 객체 하나를 꺼낸다. 코드 펜스, 앞뒤 설명, 특수 토큰(<|return|> 등)을 허용한다.
 * 객체가 아니거나 파싱할 수 없으면 undefined.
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
      // 다음 후보
    }
  }
  return undefined;
}
