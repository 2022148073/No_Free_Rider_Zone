// PUT /api/projects/:id/tasks/:taskId → save task content (idempotent) / DELETE → delete a task not on-chain yet. Owner: C
import { badRequest, date, handle, json, readJson, requireDb, requireSession, str, strList, uuid } from "@/server/http";
import { deleteTask, saveTaskContent } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  const b = await readJson(req);
  const hours = b.hours === null || b.hours === undefined ? null : Number(b.hours);
  if (hours !== null && !(hours > 0 && hours <= 999)) throw badRequest("hours must be 0–999.");
  const task = await saveTaskContent(s.wallet, uuid(id, "id"), uuid(taskId, "taskId"), {
    title: str(b.title, "title", { min: 1, max: 120 }),
    description: str(b.description ?? "", "description", { max: 2000 }),
    criteria: strList(b.criteria ?? [], "criteria", 12, 200),
    due: date(b.due, "due"),
    hours,
    why: b.why ? str(b.why, "why", { max: 300 }) : null,
  });
  return json(task);
});

export const DELETE = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  await deleteTask(s.wallet, uuid(id, "id"), uuid(taskId, "taskId"));
  return json({ ok: true });
});
