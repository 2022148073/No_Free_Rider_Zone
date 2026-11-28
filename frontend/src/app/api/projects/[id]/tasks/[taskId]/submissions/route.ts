// POST /api/projects/:id/tasks/:taskId/submissions → 제출 증빙 저장 (submit_task 전, 해시는 서버 계산). 소유자: C
import { badRequest, handle, json, optStr, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { createSubmission } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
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
