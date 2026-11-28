// S3 / Create project — S2 위에 모달
import { S02MyProjects } from "@/components/screens/S02MyProjects";
import { S03CreateProject } from "@/components/screens/S03CreateProject";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S02MyProjects />
      <S03CreateProject />
    </>
  );
}
