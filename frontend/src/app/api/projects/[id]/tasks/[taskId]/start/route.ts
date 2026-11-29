// POST /api/projects/:id/tasks/:taskId/start → share the "Start task" marker with teammates (on-chain assignee only). Owner: C
import { readTask } from "@/server/chain";
import { forbidden, handle, json, requireDb, requireSession, uuid } from "@/server/http";
import { badRequest } from "@/server/errors";
import { markTaskStarted, syncTarget } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const POST = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  const projectId = uuid(id, "id");
  const task = await syncTarget("task", uuid(taskId, "taskId"));
  if (task.project_id !== projectId) throw badRequest("Task does not belong to this project.");
  const onchain = task.task_pda ? await readTask(task.task_pda as string) : null;
  if (!onchain) throw badRequest("This task is not on-chain yet.");
  if (onchain.assignee !== s.wallet) throw forbidden("Only the task's assignee can start it.");
  await markTaskStarted(s.wallet, projectId, task.id as string);
  return json({ ok: true });
});
