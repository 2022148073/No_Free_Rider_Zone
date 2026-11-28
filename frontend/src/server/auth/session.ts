// 서버 세션 (지갑 서명 로그인 후 발급). 소유자: C
// - 쿠키 값 = base64url(payload) + "." + HMAC-SHA256(SESSION_SECRET). DB 없이 검증할 수 있어 AI 모듈도 이것만으로 인증한다.
// - 클라이언트가 보낸 지갑 주소는 믿지 않는다. 요청자의 지갑은 항상 getSession().wallet으로 얻는다.
import "server-only";

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

import { cookies } from "next/headers";

export const SESSION_COOKIE = "nfrz_session";
/** 세션 유효 시간 (초) */
export const SESSION_TTL_SECS = 12 * 60 * 60;

export interface Session {
  wallet: string;
  /** 세션 id (로그 추적용) */
  sid: string;
  /** 만료 시각 (Unix 초) */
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

/** 세션 토큰 생성 (서명 검증이 끝난 지갑만) */
export function createSessionToken(wallet: string, nowSecs = Math.floor(Date.now() / 1000)): { token: string; session: Session } {
  const key = secret();
  if (!key) throw new Error("SESSION_SECRET is not configured (32+ chars)");
  const session: Session = { wallet, sid: randomBytes(12).toString("base64url"), exp: nowSecs + SESSION_TTL_SECS };
  const body = Buffer.from(JSON.stringify(session)).toString("base64url");
  return { token: `${body}.${mac(key, body)}`, session };
}

/** 토큰 검증. 위조·만료·형식 오류면 null */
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

/** 현재 요청의 세션 (Route Handler에서 사용) */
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
