// GET /api/projects → 내가 멤버인 프로젝트 / POST {name, description} → 프로젝트 초안 (온체인 생성 전). 소유자: C
import { handle, json, readJson, requireDb, requireSession, str } from "@/server/http";
import { createProject, listProjects } from "@/server/repo";

export const GET = handle(async () => {
  const s = await requireSession();
  requireDb();
  return json(await listProjects(s.wallet));
});

export const POST = handle(async (req: Request) => {
  const s = await requireSession();
  requireDb();
  const body = await readJson(req);
  const project = await createProject(s.wallet, {
    name: str(body.name, "name", { min: 1, max: 100 }),
    description: str(body.description ?? "", "description", { max: 2000 }),
  });
  return json(project, 201);
});
