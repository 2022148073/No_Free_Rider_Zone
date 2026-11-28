// POST /api/projects/:id/tasks/:taskId/reviews {submissionId, decision, reason} → 검토 사유 (review_task와 함께). 소유자: C
import { badRequest, handle, json, readJson, requireDb, requireSession, str, uuid } from "@/server/http";
import { createReview } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const { id, taskId } = await ctx.params;
  const b = await readJson(req);
  if (b.decision !== "approved" && b.decision !== "rejected") throw badRequest("decision must be approved or rejected.");
  const reviewId = await createReview(s.wallet, uuid(id, "id"), uuid(taskId, "taskId"), {
    submissionId: uuid(b.submissionId, "submissionId"),
    decision: b.decision,
    reason: str(b.reason ?? "", "reason", { max: 1000 }),
  });
  return json({ id: reviewId }, 201);
});
