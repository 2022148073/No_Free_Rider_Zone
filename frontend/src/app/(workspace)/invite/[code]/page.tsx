// 초대 링크 /invite/:code (서비스 모드). 지갑 연결·서명 로그인 후 미리보기 → 참여
import { InviteLink } from "@/components/screens/InviteLink";

// 데이터가 로그인 후 브라우저에서만 오므로 서버에서 검사할 내용이 없다 (frontend/CLAUDE.md)
export const instant = false;

export default function Page() {
  return <InviteLink />;
}
