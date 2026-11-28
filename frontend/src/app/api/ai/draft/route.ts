// POST /api/ai/draft — AI 태스크 초안 생성. 로그인(지갑 서명 세션) 필요, DB와 무관하게 동작한다. 소유자: C
// 결과는 초안일 뿐이다: 저장·온체인 등록·합의는 클라이언트가 별도로 한다.

import { AI_ERROR_STATUS, type AiErrorBody, type AiErrorCode } from "@/server/ai/contract";
import { generateAiDraft } from "@/server/ai/generate";
import { AiError, aiConfigured } from "@/server/ai/provider";
import { validateDraftRequest } from "@/server/ai/validate";
import { getSession } from "@/server/auth/session";

/** 재시도 1회 포함 최대 소요 (배포 플랫폼 실행 제한) */
export const maxDuration = 150;

const MAX_BODY_BYTES = 64 * 1024;
const RATE_LIMIT = 10;
const RATE_WINDOW_MS = 10 * 60_000;
/** 지갑별 최근 호출 시각 (단일 인스턴스 메모리. 서버리스 다중 인스턴스에서는 근사치) */
const calls = new Map<string, number[]>();

function fail(code: AiErrorCode, error: string) {
  return Response.json({ error, code } satisfies AiErrorBody, { status: AI_ERROR_STATUS[code] });
}

function rateLimited(wallet: string, now: number): boolean {
  const recent = (calls.get(wallet) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  if (recent.length >= RATE_LIMIT) {
    calls.set(wallet, recent);
    return true;
  }
  recent.push(now);
  calls.set(wallet, recent);
  return false;
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return fail("UNAUTHENTICATED", "Sign in with your wallet first");
  if (!aiConfigured()) return fail("AI_NOT_CONFIGURED", "AI service is not configured on this server");

  const raw = await request.text();
  if (raw.length > MAX_BODY_BYTES) return fail("INVALID_INPUT", "Request is too large");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return fail("INVALID_INPUT", "Request body must be JSON");
  }
  const input = validateDraftRequest(body);
  if (!input.ok) return fail("INVALID_INPUT", input.error);

  if (rateLimited(session.wallet, Date.now())) return fail("RATE_LIMITED", "Too many AI drafts. Try again in a few minutes.");

  try {
    return Response.json(await generateAiDraft(input.value));
  } catch (e) {
    if (e instanceof AiError) return fail(e.code, e.message);
    console.error("[ai] unexpected error", e instanceof Error ? e.name : "unknown");
    return fail("AI_UPSTREAM", "AI draft failed unexpectedly");
  }
}
