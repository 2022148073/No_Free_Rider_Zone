// S3 / Create project — modal over S2
import { S02MyProjects } from "@/components/screens/S02MyProjects";
import { S03CreateProject } from "@/components/screens/S03CreateProject";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S02MyProjects />
      <S03CreateProject />
    </>
  );
}
