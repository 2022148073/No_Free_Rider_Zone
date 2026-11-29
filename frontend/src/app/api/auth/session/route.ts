// GET /api/auth/session → current session / DELETE → sign out. Owner: C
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
