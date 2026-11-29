// S16 / Contribution report
import { S16ContributionReport } from "@/components/screens/S16ContributionReport";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S16ContributionReport />;
}
