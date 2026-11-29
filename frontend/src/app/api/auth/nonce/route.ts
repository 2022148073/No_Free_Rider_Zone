// POST /api/auth/nonce {wallet} → message to sign (one-time nonce, 5-minute expiry). Owner: C
import { CLUSTER } from "@/lib/solana/config";
import { issueNonce } from "@/server/auth/siws";
import { handle, json, readJson, wallet } from "@/server/http";
import { sessionConfigured } from "@/server/auth/session";
import { HttpError } from "@/server/errors";

export const POST = handle(async (req: Request) => {
  if (!sessionConfigured()) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "SESSION_SECRET is not configured on this server.");
  const body = await readJson(req);
  // The message's domain must be the address the browser actually uses (Phantom and others warn or block SIWS messages whose domain differs from the site).
  // With `next start --hostname 0.0.0.0`, req.url is the bind address (0.0.0.0), so use the Host header (X-Forwarded-* behind a proxy).
  const url = new URL(req.url);
  const safe = (v: string | null) => (v && /^[A-Za-z0-9.\-:[\]]{1,253}$/.test(v) ? v : null);
  const host = safe(req.headers.get("x-forwarded-host")?.split(",")[0].trim() ?? null) ?? safe(req.headers.get("host")) ?? url.host;
  const proto = req.headers.get("x-forwarded-proto")?.split(",")[0].trim() === "https" ? "https" : url.protocol.replace(":", "");
  const res = await issueNonce({ domain: host, uri: `${proto}://${host}`, wallet: wallet(body.wallet, "wallet"), chainId: `solana:${CLUSTER}` });
  return json(res);
});
