// POST /api/auth/nonce {wallet} → 서명할 문장 (일회용 nonce, 5분 만료). 소유자: C
import { CLUSTER } from "@/lib/solana/config";
import { issueNonce } from "@/server/auth/siws";
import { handle, json, readJson, wallet } from "@/server/http";
import { sessionConfigured } from "@/server/auth/session";
import { HttpError } from "@/server/errors";

export const POST = handle(async (req: Request) => {
  if (!sessionConfigured()) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "SESSION_SECRET is not configured on this server.");
  const body = await readJson(req);
  const url = new URL(req.url);
  const res = await issueNonce({ domain: url.host, uri: url.origin, wallet: wallet(body.wallet, "wallet"), chainId: `solana:${CLUSTER}` });
  return json(res);
});
