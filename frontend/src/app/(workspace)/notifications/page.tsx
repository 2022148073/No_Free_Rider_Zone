// S4 / Notifications · invitation
import { S04Invitation } from "@/components/screens/S04Invitation";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S04Invitation />;
}
