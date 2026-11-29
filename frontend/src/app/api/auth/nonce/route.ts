// POST /api/auth/nonce {wallet} → 서명할 문장 (일회용 nonce, 5분 만료). 소유자: C
import { CLUSTER } from "@/lib/solana/config";
import { issueNonce } from "@/server/auth/siws";
import { handle, json, readJson, wallet } from "@/server/http";
import { sessionConfigured } from "@/server/auth/session";
import { HttpError } from "@/server/errors";

export const POST = handle(async (req: Request) => {
  if (!sessionConfigured()) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "SESSION_SECRET is not configured on this server.");
  const body = await readJson(req);
  // 서명 문장의 도메인은 브라우저가 실제로 접속한 주소여야 한다 (Phantom 등은 SIWS 문장의 도메인과 사이트가 다르면 경고·차단).
  // `next start --hostname 0.0.0.0`이면 req.url이 바인딩 주소(0.0.0.0)라서 Host 헤더(프록시 뒤면 X-Forwarded-*)를 쓴다.
  const url = new URL(req.url);
  const safe = (v: string | null) => (v && /^[A-Za-z0-9.\-:[\]]{1,253}$/.test(v) ? v : null);
  const host = safe(req.headers.get("x-forwarded-host")?.split(",")[0].trim() ?? null) ?? safe(req.headers.get("host")) ?? url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "https" ? "https" : url.protocol.replace(":", "");
  const res = await issueNonce({ domain: host, uri: `${proto}://${host}`, wallet: wallet(body.wallet, "wallet"), chainId: `solana:${CLUSTER}` });
  return json(res);
});
