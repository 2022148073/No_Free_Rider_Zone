// POST /api/projects/:id/change-requests {note} → reason for an agreement change request (sent with request_changes). Owner: C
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
