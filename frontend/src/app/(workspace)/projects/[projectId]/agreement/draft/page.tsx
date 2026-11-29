// S8 / Draft with AI (setup) — modal over S7
import { S07AgreementEditor } from "@/components/screens/S07AgreementEditor";
import { S08AiDraftSetup } from "@/components/screens/S08AiDraftSetup";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S07AgreementEditor />
      <S08AiDraftSetup />
    </>
  );
}
