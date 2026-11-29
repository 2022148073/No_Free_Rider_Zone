// POST: 제출 첨부 파일 업로드 (multipart "file", 최대 5MB, 제출자 본인) / GET: 내려받기 (프로젝트 멤버만). 소유자: C
import { createHash } from "node:crypto";

import { badRequest, handle, json, requireDb, requireSession, uuid } from "@/server/http";
import { getSubmissionFile, MAX_FILE_BYTES, saveSubmissionFile } from "@/server/repo";

type Ctx = { params: Promise<{ id: string; taskId: string; submissionId: string }> };

const ids = async (ctx: Ctx) => {
  const { id, taskId, submissionId } = await ctx.params;
  return [uuid(id, "id"), uuid(taskId, "taskId"), uuid(submissionId, "submissionId")] as const;
};

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const [projectId, taskId, submissionId] = await ids(ctx);
  if (Number(req.headers.get("content-length") ?? 0) > MAX_FILE_BYTES + 64 * 1024) throw badRequest("Files must be 5 MB or smaller.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File)) throw badRequest("Attach a file in the \"file\" field.");
  if (file.size < 1 || file.size > MAX_FILE_BYTES) throw badRequest("Files must be 5 MB or smaller.");
  const data = new Uint8Array(await file.arrayBuffer());
  const sha256 = createHash("sha256").update(data).digest("hex");
  await saveSubmissionFile(s.wallet, projectId, taskId, submissionId, { name: file.name, type: file.type.slice(0, 100), data, sha256 });
  return json({ ok: true, size: data.length, sha256 }, 201);
});

export const GET = handle(async (_req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const [projectId, taskId, submissionId] = await ids(ctx);
  const f = await getSubmissionFile(s.wallet, projectId, taskId, submissionId);
  // 항상 첨부로 내려준다 (브라우저에서 바로 열지 않음 → 업로드한 HTML·스크립트가 실행되지 않게)
  const ascii = f.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "_");
  return new Response(Buffer.from(f.data), {
    headers: {
      "content-type": "application/octet-stream",
      "content-disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(f.name)}`,
      "x-content-type-options": "nosniff",
      "cache-control": "private, no-store",
    },
  });
});
