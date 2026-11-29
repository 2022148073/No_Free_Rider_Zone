// S14 / Cleanup period (task takeover)
import { S14CleanupPeriod } from "@/components/screens/S14CleanupPeriod";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S14CleanupPeriod />;
}
