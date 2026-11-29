// Server session (issued after wallet sign-in). Owner: C
// - Cookie value = base64url(payload) + "." + HMAC-SHA256(SESSION_SECRET). Verifiable without the DB, so the AI module authenticates with it alone.
// - Never trust a wallet address sent by the client. The requester's wallet always comes from getSession().wallet.
import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

export const SESSION_COOKIE = "nfrz_session";
/** Session lifetime (seconds) */
export const SESSION_TTL_SECS = 12 * 60 * 60;

export interface Session {
  wallet: string;
  /** Session id (for log tracing) */
  sid: string;
  /** Expiry (Unix seconds) */
  exp: number;
}

function secret(): Buffer | null {
  const s = process.env.SESSION_SECRET;
  return s && s.length >= 32 ? Buffer.from(s, "utf8") : null;
}

export function sessionConfigured(): boolean {
  return secret() !== null;
}

function mac(key: Buffer, body: string): string {
  return createHmac("sha256", key).update(body).digest("base64url");
}

/** Creates a session token (only for wallets whose signature was verified) */
export function createSessionToken(wallet: string, nowSecs = Math.floor(Date.now() / 1000)): { token: string; session: Session } {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET is not configured (32+ chars)");
  const session: Session = { wallet, sid: randomBytes(12).toString("base64url"), exp: nowSecs + SESSION_TTL_SECS };
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { token: `${body}.${mac(key, body)}`, session };
}

/** Verifies a token. null if forged, expired or malformed */
export function verifySessionToken(token: string | undefined, nowSecs = Math.floor(Date.now() / 1000)): Session | null {
  const key = secret();
  if (!key || !token) return null;
  const [body, sig] = token.split(".");
  if (!body || !sig) return null;
  const expected = Buffer.from(mac(key, body));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const s = JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as Session;
    if (typeof s.wallet !== "string" || typeof s.exp !== "number" || s.exp <= nowSecs) return null;
    return s;
  } catch {
    return null;
  }
}

/** Session of the current request (for Route Handlers) */
export async function getSession(): Promise<Session | null> {
  const store = await cookies();
  return verifySessionToken(store.get(SESSION_COOKIE)?.value);
}

export async function setSessionCookie(token: string, session: Session) {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    expires: new Date(session.exp * 1000),
  });
}

export async function clearSessionCookie() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
}
