// Invite link /invite/:code (service mode). Connect wallet and sign in → preview → join
import { InviteLink } from "@/components/screens/InviteLink";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <InviteLink />;
}
