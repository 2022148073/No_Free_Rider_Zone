// GET /api/notifications → my notifications / PATCH {ids} → mark as read. Owner: C
import { badRequest, handle, json, readJson, requireDb, requireSession, uuid } from "@/server/http";
import { listNotifications, markNotificationsRead } from "@/server/repo";

export const GET = handle(async () => {
  const s = await requireSession();
  requireDb();
  return json(await listNotifications(s.wallet));
});

export const PATCH = handle(async (req: Request) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  if (!Array.isArray(b.ids) || b.ids.length > 100) throw badRequest("ids must be a list of up to 100.");
  await markNotificationsRead(s.wallet, b.ids.map((x, i) => uuid(x, `ids[${i}]`)));
  return json({ ok: true });
});
