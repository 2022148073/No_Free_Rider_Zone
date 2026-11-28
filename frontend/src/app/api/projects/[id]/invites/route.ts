// POST /api/projects/:id/invites {maxUses, ttlHours} → 초대 링크 코드 (팀장만). 소유자: C
import { handle, int, json, readJson, requireDb, requireSession, uuid } from "@/server/http";
import { createInvite } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const body = await readJson(req);
  const invite = await createInvite(s.wallet, uuid((await ctx.params).id, "id"), int(body.maxUses ?? 5, "maxUses", 1, 5), int(body.ttlHours ?? 72, "ttlHours", 1, 24 * 14));
  return json(invite, 201);
});
