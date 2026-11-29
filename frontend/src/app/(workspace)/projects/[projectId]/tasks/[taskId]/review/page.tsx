// S13 / Review submission — modal over the board (S11, S14)
import { ProjectBoard } from "@/components/project/ProjectBoard";
import { S13ReviewSubmission } from "@/components/screens/S13ReviewSubmission";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <ProjectBoard />
      <S13ReviewSubmission />
    </>
  );
}
