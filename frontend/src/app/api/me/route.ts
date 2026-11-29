// GET /api/me → my profile / PUT {displayName} → save the display name (wallet = session). Owner: C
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
