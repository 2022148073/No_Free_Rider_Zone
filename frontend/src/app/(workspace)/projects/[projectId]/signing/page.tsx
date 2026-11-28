// S10 / Agreement signing
import { S10AgreementSigning } from "@/components/screens/S10AgreementSigning";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S10AgreementSigning />;
}
