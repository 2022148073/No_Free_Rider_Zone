// S8 / Draft with AI (setup) — S7 위에 모달
import { S07AgreementEditor } from "@/components/screens/S07AgreementEditor";
import { S08AiDraftSetup } from "@/components/screens/S08AiDraftSetup";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S07AgreementEditor />
      <S08AiDraftSetup />
    </>
  );
}
