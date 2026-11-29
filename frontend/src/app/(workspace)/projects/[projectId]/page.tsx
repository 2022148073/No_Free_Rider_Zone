// S11 / Project dashboard
import { S11ProjectDashboard } from "@/components/screens/S11ProjectDashboard";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S11ProjectDashboard />;
}
