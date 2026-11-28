// S9 / AI draft result — S7 위에 모달
import { S07AgreementEditor } from "@/components/screens/S07AgreementEditor";
import { S09AiDraftResult } from "@/components/screens/S09AiDraftResult";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S07AgreementEditor />
      <S09AiDraftResult />
    </>
  );
}
