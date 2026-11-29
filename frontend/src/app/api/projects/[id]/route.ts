// GET /api/projects/:id → off-chain detail (members only) / PATCH {name, description} → leader only, before it is on-chain. Owner: C
import { handle, json, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { getProjectDetail, updateProjectMeta } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  return json(await getProjectDetail(s.wallet, uuid((await ctx.params).id, "id")));
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const body = await readJson(req);
  return json(
    await updateProjectMeta(s.wallet, uuid((await ctx.params).id, "id"), {
      name: str(body.name, "name", { min: 1, max: 100 }),
      description: str(body.description ?? "", "description", { max: 2000 }),
    }),
  );
});
