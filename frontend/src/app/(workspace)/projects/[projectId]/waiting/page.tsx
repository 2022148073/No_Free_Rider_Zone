// S5 / Waiting room
import { S05WaitingRoom } from "@/components/screens/S05WaitingRoom";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S05WaitingRoom />;
}
