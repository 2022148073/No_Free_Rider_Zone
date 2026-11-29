// S9 / AI draft result — modal over S7
import { S07AgreementEditor } from "@/components/screens/S07AgreementEditor";
import { S09AiDraftResult } from "@/components/screens/S09AiDraftResult";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S07AgreementEditor />
      <S09AiDraftResult />
    </>
  );
}
