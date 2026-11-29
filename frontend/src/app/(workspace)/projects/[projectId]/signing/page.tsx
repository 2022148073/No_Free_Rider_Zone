// S10 / Agreement signing
import { S10AgreementSigning } from "@/components/screens/S10AgreementSigning";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S10AgreementSigning />;
}
