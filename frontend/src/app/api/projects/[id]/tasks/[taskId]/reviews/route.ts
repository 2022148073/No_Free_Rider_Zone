// POST /api/projects/:id/tasks/:taskId/reviews {submissionId, decision, reason} → 검토 사유 (review_task와 함께). 소유자: C
import { badRequest, handle, json, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { readProject, readTask } from "@/server/chain";
import { createReview, projectPdaOf, syncTarget } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  // 검토는 온체인 멤버만, 담당자 본인은 불가 (금전 관련 권한은 온체인 기준)
  const task = await syncTarget("task", uuid(taskId, "taskId"));
  if (task.project_id !== uuid(id, "id")) throw badRequest("Task does not belong to this project.");
  const [onchainProject, onchainTask] = await Promise.all([readProject(await projectPdaOf(task.project_id as string)), task.task_pda ? readTask(task.task_pda as string) : null]);
  if (!onchainProject || !onchainTask) throw badRequest("This task is not on-chain yet.");
  if (!onchainProject.members.includes(s.wallet)) throw badRequest("Only on-chain members can review.");
  if (onchainTask.assignee === s.wallet) throw badRequest("You cannot review your own task.");
  const b = await readJson(req);
  if (b.decision !== "approved" && b.decision !== "rejected") throw badRequest("decision must be approved or rejected.");
  const reviewId = await createReview(s.wallet, uuid(id, "id"), uuid(taskId, "taskId"), {
    submissionId: uuid(b.submissionId, "submissionId"),
    decision: b.decision,
    reason: str(b.reason ?? "", "reason", { max: 1000 }),
  });
  return json({ id: reviewId }, 201);
});
