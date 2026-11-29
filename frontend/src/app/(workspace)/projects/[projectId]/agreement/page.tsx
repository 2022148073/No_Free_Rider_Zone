// S7 / Team agreement editor
import { S07AgreementEditor } from "@/components/screens/S07AgreementEditor";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S07AgreementEditor />;
}
