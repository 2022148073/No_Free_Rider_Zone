// S12 / Task detail and submission — 보드(S11·S14) 위에 모달
import { ProjectBoard } from "@/components/project/ProjectBoard";
import { S12TaskSubmission } from "@/components/screens/S12TaskSubmission";

export default function Page() {
  return (
    <>
      <ProjectBoard />
      <S12TaskSubmission />
    </>
  );
}
