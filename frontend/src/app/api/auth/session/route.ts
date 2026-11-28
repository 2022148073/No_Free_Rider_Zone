// GET /api/auth/session → 현재 세션 / DELETE → 로그아웃. 소유자: C
import { clearSessionCookie } from "@/server/auth/session";
import { dbConfigured } from "@/server/db";
import { handle, json, requireSession } from "@/server/http";
import { getProfile } from "@/server/repo";

export const GET = handle(async () => {
  const s = await requireSession();
  const profile = dbConfigured() ? await getProfile(s.wallet) : null;
  return json({ wallet: s.wallet, exp: s.exp, profile });
});

export const DELETE = handle(async () => {
  await clearSessionCookie();
  return json({ ok: true });
});
