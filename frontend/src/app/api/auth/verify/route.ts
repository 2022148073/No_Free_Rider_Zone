// POST /api/auth/verify {nonce, signature(base64)} → verify the signature and issue the session cookie. Owner: C
// The wallet address comes from the message stored when the nonce was issued, not from client input.
import { consumeNonce, verifyWalletSignature } from "@/server/auth/siws";
import { createSessionToken, sessionConfigured, setSessionCookie } from "@/server/auth/session";
import { dbConfigured } from "@/server/db";
import { HttpError } from "@/server/errors";
import { handle, json, readJson, str } from "@/server/http";
import { getProfile } from "@/server/repo";

export const POST = handle(async (req: Request) => {
  if (!sessionConfigured()) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "SESSION_SECRET is not configured on this server.");
  const body = await readJson(req);
  const nonce = str(body.nonce, "nonce", { min: 32, max: 32 });
  const signature = Buffer.from(str(body.signature, "signature", { min: 80, max: 100 }), "base64");
  const issued = await consumeNonce(nonce);
  if (!issued) throw new HttpError(401, "NONCE_INVALID", "The sign-in request expired or was already used. Try again.");
  if (!verifyWalletSignature(issued.wallet, issued.message, signature)) throw new HttpError(401, "BAD_SIGNATURE", "The wallet signature is not valid.");
  const { token, session } = createSessionToken(issued.wallet);
  await setSessionCookie(token, session);
  const profile = dbConfigured() ? await getProfile(session.wallet) : null;
  return json({ wallet: session.wallet, exp: session.exp, profile });
});
