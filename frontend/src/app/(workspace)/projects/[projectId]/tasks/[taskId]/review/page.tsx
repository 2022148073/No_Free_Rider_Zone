// S13 / Review submission — 보드(S11·S14) 위에 모달
import { ProjectBoard } from "@/components/project/ProjectBoard";
import { S13ReviewSubmission } from "@/components/screens/S13ReviewSubmission";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <ProjectBoard />
      <S13ReviewSubmission />
    </>
  );
}
