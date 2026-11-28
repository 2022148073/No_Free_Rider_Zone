// GET /api/me → 내 프로필 / PUT {displayName} → 표시 이름 저장 (지갑 = 세션). 소유자: C
import { handle, json, notFound, readJson, requireDb, requireSession, str } from "@/server/http";
import { getProfile, upsertProfile } from "@/server/repo";

export const GET = handle(async () => {
  const s = await requireSession();
  requireDb();
  const profile = await getProfile(s.wallet);
  if (!profile) throw notFound("No display name yet.");
  return json(profile);
});

export const PUT = handle(async (req: Request) => {
  const s = await requireSession();
  requireDb();
  const body = await readJson(req);
  return json(await upsertProfile(s.wallet, str(body.displayName, "displayName", { min: 1, max: 20 })));
});
