// POST /api/projects/:id/agreements → 합의서 새 버전 (서버가 agreement_hash 계산). 소유자: C
import { badRequest, handle, int, json, readJson, requireDb, requireSession, str, strList, uuid, wallet } from "@/server/http";
import { createAgreementVersion } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const b = await readJson(req);
  const depositLamports = str(b.depositLamports, "depositLamports", { min: 1, max: 20 });
  if (!/^\d+$/.test(depositLamports)) throw badRequest("depositLamports must be an integer string.");
  if (!Array.isArray(b.tasks) || b.tasks.length < 1 || b.tasks.length > 32) throw badRequest("tasks must have 1–32 items.");
  const tasks = b.tasks.map((t: Record<string, unknown>, i: number) => ({
    index: int(t.index, `tasks[${i}].index`, 0, 4_000_000_000),
    assignee: wallet(t.assignee, `tasks[${i}].assignee`),
    points: int(t.points, `tasks[${i}].points`, 1, 100),
    taskId: uuid(t.taskId, `tasks[${i}].taskId`),
  }));
  const agreement = await createAgreementVersion(s.wallet, uuid((await ctx.params).id, "id"), {
    depositLamports,
    teamSize: int(b.teamSize, "teamSize", 2, 6),
    deadline: int(b.deadline, "deadline", 0, 2 ** 40),
    cleanupPeriod: int(b.cleanupPeriod, "cleanupPeriod", 0, 30 * 86400),
    tasks,
    terms: strList(b.terms ?? [], "terms", 30, 500),
  });
  return json(agreement, 201);
});
