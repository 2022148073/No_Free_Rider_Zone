// S6 / My working style — S5 위에 모달
import { S05WaitingRoom } from "@/components/screens/S05WaitingRoom";
import { S06WorkingStyle } from "@/components/screens/S06WorkingStyle";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return (
    <>
      <S05WaitingRoom />
      <S06WorkingStyle />
    </>
  );
}
