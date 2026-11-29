// S12 / Task detail and submission — modal over the board (S11, S14)
import { ProjectBoard } from "@/components/project/ProjectBoard";
import { S12TaskSubmission } from "@/components/screens/S12TaskSubmission";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <ProjectBoard />
      <S12TaskSubmission />
    </>
  );
}
