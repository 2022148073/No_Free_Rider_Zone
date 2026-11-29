// POST /api/projects/:id/tasks/:taskId/submissions → 제출 증빙 저장 (submit_task 전, 해시는 서버 계산). 소유자: C
import { badRequest, handle, json, optStr, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { readTask } from "@/server/chain";
import { createSubmission, syncTarget } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  // 제출은 온체인 담당자만 (금전 관련 권한은 온체인 기준)
  const task = await syncTarget("task", uuid(taskId, "taskId"));
  if (task.project_id !== uuid(id, "id")) throw badRequest("Task does not belong to this project.");
  const onchain = task.task_pda ? await readTask(task.task_pda as string) : null;
  if (!onchain) throw badRequest("This task is not on-chain yet.");
  if (onchain.assignee !== s.wallet) throw badRequest("Only the task's on-chain assignee can submit.");
  const b = await readJson(req);
  const url = str(b.url ?? "", "url", { max: 500 });
  if (url && !/^https?:\/\//i.test(url)) throw badRequest("url must start with http:// or https://");
  const checked = Array.isArray(b.checked) ? b.checked.filter((n) => Number.isInteger(n) && n >= 0 && n < 12) : [];
  const sub = await createSubmission(s.wallet, uuid(id, "id"), uuid(taskId, "taskId"), {
    url,
    note: str(b.note ?? "", "note", { max: 2000 }),
    fileName: optStr(b.fileName, "fileName", 200),
    checked,
  });
  return json(sub, 201);
});
