// PUT /api/projects/:id/draft → save an AI draft (new or edited) / PATCH {draftId, status} → mark applied or discarded. Owner: C
// A draft is only a proposal. Applying it never replaces on-chain task registration or the team's agreement.
import type { DraftTaskDto } from "@/lib/backend/types";
import { badRequest, date, handle, int, json, readJson, requireDb, requireSession, str, strList, uuid, wallet } from "@/server/http";
import { closeDraft, saveDraft } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

function draftTasks(v: unknown): DraftTaskDto[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 32) throw badRequest("tasks must have 1–32 items.");
  return v.map((t: Record<string, unknown>, i) => ({
    id: str(t.id, `tasks[${i}].id`, { min: 1, max: 64 }),
    title: str(t.title, `tasks[${i}].title`, { min: 1, max: 120 }),
    description: str(t.description ?? "", `tasks[${i}].description`, { max: 2000 }),
    criteria: strList(t.criteria ?? [], `tasks[${i}].criteria`, 12, 200),
    due: date(t.due, `tasks[${i}].due`),
    hours: t.hours === null || t.hours === undefined ? null : Number(t.hours),
    why: t.why ? str(t.why, `tasks[${i}].why`, { max: 300 }) : null,
    assignee: t.assignee === null ? null : wallet(t.assignee, `tasks[${i}].assignee`),
    points: int(t.points, `tasks[${i}].points`, 1, 100),
  }));
}

export const PUT = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  const tasks = draftTasks(b.tasks);
  const draft = await saveDraft(s.wallet, uuid((await ctx.params).id, "id"), {
    id: b.id ? uuid(b.id, "id") : null,
    brief: str(b.brief, "brief", { min: 1, max: 10000 }),
    count: int(b.count, "count", 1, 32),
    approach: b.approach === "strengths" ? "strengths" : "even",
    tasks,
    model: b.model ? str(b.model, "model", { max: 80 }) : null,
    edited: b.edited === true,
    regenerationsLeft: int(b.regenerationsLeft ?? 2, "regenerationsLeft", 0, 10),
  });
  return json(draft);
});

export const PATCH = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  if (b.status !== "applied" && b.status !== "discarded") throw badRequest("status must be applied or discarded.");
  await closeDraft(s.wallet, uuid((await ctx.params).id, "id"), uuid(b.draftId, "draftId"), b.status);
  return json({ ok: true });
});
