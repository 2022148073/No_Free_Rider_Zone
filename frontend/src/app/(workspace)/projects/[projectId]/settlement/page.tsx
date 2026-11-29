// S15 / Settlement result
import { S15Settlement } from "@/components/screens/S15Settlement";

// Data loads in the browser after sign-in, so there is nothing for the server to validate (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S15Settlement />;
}
