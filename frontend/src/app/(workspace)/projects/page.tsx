// S2 / My Projects
import { S02MyProjects } from "@/components/screens/S02MyProjects";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S02MyProjects />;
}
