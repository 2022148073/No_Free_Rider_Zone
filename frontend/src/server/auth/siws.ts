// 지갑 서명 로그인 (Sign-In With Solana 형식의 문장 + ed25519 검증). 소유자: C
// 흐름: POST /api/auth/nonce → 서버가 nonce·만료가 들어간 문장을 만들어 저장 → 지갑 signMessage
//      → POST /api/auth/verify → nonce를 원자적으로 소비(재사용 불가) → 저장된 문장에 대한 서명 검증 → 세션 쿠키
import { createPublicKey, randomBytes, verify } from "node:crypto";

import { PublicKey } from "@solana/web3.js";

import { dbConfigured, getDb } from "../db";

/** nonce 유효 시간 */
export const NONCE_TTL_MS = 5 * 60 * 1000;

// ed25519 공개키 32바이트 → SPKI DER
const SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

export function verifyWalletSignature(wallet: string, message: string, signature: Uint8Array): boolean {
  try {
    if (signature.length !== 64) return false;
    const key = createPublicKey({ key: Buffer.concat([SPKI_PREFIX, new PublicKey(wallet).toBuffer()]), format: "der", type: "spki" });
    return verify(null, Buffer.from(message, "utf8"), key, Buffer.from(signature));
  } catch {
    return false;
  }
}

export function buildSignInMessage(a: { domain: string; uri: string; wallet: string; nonce: string; issuedAt: Date; expiresAt: Date; chainId: string }): string {
  return [
    `${a.domain} wants you to sign in with your Solana account:`,
    a.wallet,
    "",
    "Sign in to No Free Rider Zone. This does not send a transaction or cost any fees.",
    "",
    `URI: ${a.uri}`,
    "Version: 1",
    `Chain ID: ${a.chainId}`,
    `Nonce: ${a.nonce}`,
    `Issued At: ${a.issuedAt.toISOString()}`,
    `Expiration Time: ${a.expiresAt.toISOString()}`,
  ].join("\n");
}

// ---------- nonce 저장소 (DB가 없으면 메모리: 단일 서버 개발용) ----------

interface NonceRecord {
  wallet: string;
  message: string;
  expiresAt: number;
  used: boolean;
}
const memory = new Map<string, NonceRecord>();

export async function issueNonce(a: { domain: string; uri: string; wallet: string; chainId: string; now?: Date }) {
  const now = a.now ?? new Date();
  const nonce = randomBytes(16).toString("hex");
  const expiresAt = new Date(now.getTime() + NONCE_TTL_MS);
  const message = buildSignInMessage({ ...a, nonce, issuedAt: now, expiresAt });
  if (dbConfigured()) {
    const db = getDb();
    await db.query("delete from auth_nonces where expires_at < now() - interval '1 day'");
    await db.query("insert into auth_nonces (nonce, wallet, message, expires_at) values ($1, $2, $3, $4)", [nonce, a.wallet, message, expiresAt.toISOString()]);
  } else {
    for (const [k, v] of memory) if (v.expiresAt < now.getTime()) memory.delete(k);
    memory.set(nonce, { wallet: a.wallet, message, expiresAt: expiresAt.getTime(), used: false });
  }
  return { nonce, message, expiresAt: expiresAt.toISOString() };
}

/** nonce를 한 번만 꺼낸다. 이미 쓰였거나 만료됐으면 null */
export async function consumeNonce(nonce: string, now = new Date()): Promise<{ wallet: string; message: string } | null> {
  if (dbConfigured()) {
    const rows = await getDb().query<{ wallet: string; message: string }>(
      "update auth_nonces set used_at = $2 where nonce = $1 and used_at is null and expires_at > $2 returning wallet, message",
      [nonce, now.toISOString()],
    );
    return rows[0] ?? null;
  }
  const r = memory.get(nonce);
  if (!r || r.used || r.expiresAt <= now.getTime()) return null;
  r.used = true;
  return { wallet: r.wallet, message: r.message };
}
