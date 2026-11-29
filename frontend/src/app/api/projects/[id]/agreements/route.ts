// POST /api/projects/:id/agreements {terms} → 합의서 새 버전. 소유자: C
// agreement_hash는 클라이언트 값이 아니라 서버가 RPC로 읽은 실제 온체인 태스크(담당자·포인트·contentHash)와
// 프로젝트 값(보증금·인원·마감·정리 기간)으로 hash.ts로 계산한다. 제안자는 온체인 멤버여야 한다.
import { readProject, readTasks } from "@/server/chain";
import { conflict, forbidden, handle, json, readJson, requireDb, requireSession, strList, uuid } from "@/server/http";
import { createAgreementVersion, projectPdaOf } from "@/server/repo";

type Ctx = { params: Promise<{ id: string }> };

export const POST = handle(async (req: Request, ctx: Ctx) => {
  const s = await requireSession();
  requireDb();
  const projectId = uuid((await ctx.params).id, "id");
  const b = await readJson(req);
  const pda = await projectPdaOf(projectId);
  const p = await readProject(pda);
  if (!p) throw conflict("This project is not on-chain yet.");
  if (!p.members.includes(s.wallet)) throw forbidden("Only on-chain members can propose the agreement.");
  if (p.status !== "Agreement") throw conflict("The agreement can only be proposed while the team is writing it.");
  const tasks = await readTasks(pda);
  const agreement = await createAgreementVersion(
    s.wallet,
    projectId,
    { project: pda, depositLamports: p.depositLamports, teamSize: p.teamSize, deadline: p.deadline, cleanupPeriod: p.cleanupPeriod, onchainVersion: p.agreementVersion + 1, tasks },
    strList(b.terms ?? [], "terms", 30, 500),
  );
  return json(agreement, 201);
});
