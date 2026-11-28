// POST /api/projects/:id/change-requests {note} → 합의서 변경 요청 사유 (request_changes와 함께). 소유자: C
import { handle, json, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { addChangeRequest } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  await addChangeRequest(s.wallet, uuid((await ctx.params).id, "id"), str(b.note, "note", { min: 1, max: 1000 }));
  return json({ ok: true }, 201);
});
