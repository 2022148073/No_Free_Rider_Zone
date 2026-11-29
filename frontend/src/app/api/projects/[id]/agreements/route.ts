// POST /api/projects/:id/agreements {terms} → new agreement version. Owner: C
// agreement_hash is not taken from the client: the server computes it with hash.ts from the actual on-chain tasks (assignee, points, contentHash)
// and project values (deposit, team size, deadline, cleanup period) read over RPC. The proposer must be an on-chain member.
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
