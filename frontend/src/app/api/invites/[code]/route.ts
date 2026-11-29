// GET /api/invites/:code → invitation preview / POST → accept (added to the off-chain access list). Owner: C
import { handle, json, requireDb, requireSession, str } from "@/server/http";
import { acceptInvite, previewInvite } from "@/server/repo";

type Ctx = { params: Promise<{ code: string }> };
const code = async (ctx: Ctx) => str((await ctx.params).code, "code", { min: 16, max: 16 });

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  return json(await previewInvite(s.wallet, await code(ctx)));
});

export const POST = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  return json(await acceptInvite(s.wallet, await code(ctx)));
});
