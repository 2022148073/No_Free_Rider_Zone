// PUT /api/projects/:id/working-style → save my working style (own only). Owner: C
import { ROLES } from "@/lib/app/types";
import { badRequest, handle, int, json, optDate, readJson, requireDb, requireSession, str, strList, uuid } from "@/server/http";
import { saveWorkingStyle } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

const roles = (v: unknown, field: string) => {
  const list = strList(v, field, ROLES.length, 40);
  if (list.some((r) => !(ROLES as readonly string[]).includes(r))) throw badRequest(`${field} has an unknown role.`);
  return list;
};

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  const busyStart = optDate(b.busyStart, "busyStart");
  const busyEnd = optDate(b.busyEnd, "busyEnd");
  if (busyStart && busyEnd && busyEnd < busyStart) throw badRequest("busyEnd must be on or after busyStart.");
  await saveWorkingStyle(s.wallet, uuid((await ctx.params).id, "id"), {
    good: roles(b.good, "good"),
    avoid: roles(b.avoid, "avoid"),
    hours: int(b.hours, "hours", 0, 80),
    busyStart: busyStart ?? "",
    busyEnd: busyEnd ?? "",
    notes: str(b.notes ?? "", "notes", { max: 500 }),
  });
  return json({ ok: true });
});
