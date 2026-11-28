// S16 / Contribution report
import { S16ContributionReport } from "@/components/screens/S16ContributionReport";

// 목업 데이터가 브라우저에만 있어 서버에서 검사할 내용이 없다. 실연결 후 제거 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <S16ContributionReport />;
}
