// GET /api/projects → projects I am a member of / POST {name, description} → project draft (before it is on-chain). Owner: C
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
