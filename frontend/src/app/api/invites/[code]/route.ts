// GET /api/invites/:code → 초대 미리보기 / POST → 수락 (오프체인 접근 목록에 추가). 소유자: C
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
