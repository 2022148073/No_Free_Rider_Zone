// S6 / My working style — modal over S5
import { S05WaitingRoom } from "@/components/screens/S05WaitingRoom";
import { S06WorkingStyle } from "@/components/screens/S06WorkingStyle";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S05WaitingRoom />
      <S06WorkingStyle />
    </>
  );
}
