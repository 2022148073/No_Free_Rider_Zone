// Route Handler helpers: error responses, auth/DB requirements, input validation. Owner: C
import "server-only";

import { NextResponse } from "next/server";

import { dbConfigured } from "./db";
import { getSession, sessionConfigured, type Session } from "./auth/session";

export { HttpError, badRequest, forbidden, notFound, conflict } from "./errors";
import { HttpError, badRequest } from "./errors";

/** Wraps a handler: HttpError → JSON, anything else → 500 (internal messages hidden) */
export function handle<C>(fn: (req: Request, ctx: C) => Promise<Response>) {
  return async (req: Request, ctx: C): Promise<Response> => {
    try {
      return await fn(req, ctx);
    } catch (e) {
      if (e instanceof HttpError) return NextResponse.json({ error: e.message, code: e.code }, { status: e.status });
      const pgCode = (e as { code?: string })?.code;
      if (pgCode === "23505") return NextResponse.json({ error: "Already exists.", code: "CONFLICT" }, { status: 409 });
      if (pgCode === "P0001") return NextResponse.json({ error: "This record is confirmed on-chain and cannot be changed.", code: "IMMUTABLE" }, { status: 409 });
      console.error("[api]", req.method, new URL(req.url).pathname, (e as Error)?.message);
      return NextResponse.json({ error: "Internal server error.", code: "INTERNAL" }, { status: 500 });
    }
  };
}

export function requireDb() {
  if (!dbConfigured()) throw new HttpError(503, "DB_NOT_CONFIGURED", "The database is not configured on this server.");
}

/** Signed-in wallet. Comes only from the session issued after signature verification, never from a client-sent address */
export async function requireSession(): Promise<Session> {
  if (!sessionConfigured()) throw new HttpError(503, "AUTH_NOT_CONFIGURED", "SESSION_SECRET is not configured on this server.");
  const s = await getSession();
  if (!s) throw new HttpError(401, "UNAUTHENTICATED", "Sign in with your wallet first.");
  return s;
}

const MAX_BODY = 64 * 1024;

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  const text = await req.text();
  if (text.length > MAX_BODY) throw badRequest("Request body is too large.");
  try {
    const v = JSON.parse(text || "{}");
    if (!v || typeof v !== "object" || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw badRequest("Request body must be a JSON object.");
  }
}

// ---------- Input validation ----------

export function str(v: unknown, field: string, { min = 0, max }: { min?: number; max: number }): string {
  if (typeof v !== "string") throw badRequest(`${field} must be a string.`);
  const s = v.trim();
  if (s.length < min || s.length > max) throw badRequest(`${field} must be ${min}–${max} characters.`);
  return s;
}

export function optStr(v: unknown, field: string, max: number): string | null {
  if (v === null || v === undefined || v === "") return null;
  return str(v, field, { max });
}

export function int(v: unknown, field: string, min: number, max: number): number {
  if (typeof v !== "number" || !Number.isInteger(v) || v < min || v > max) throw badRequest(`${field} must be an integer ${min}–${max}.`);
  return v;
}

export function strList(v: unknown, field: string, maxItems: number, maxLen: number): string[] {
  if (!Array.isArray(v) || v.length > maxItems) throw badRequest(`${field} must be a list of up to ${maxItems} items.`);
  return v.map((x, i) => str(x, `${field}[${i}]`, { min: 1, max: maxLen }));
}

export function date(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(`${v}T00:00:00Z`))) {
    throw badRequest(`${field} must be a YYYY-MM-DD date.`);
  }
  return v;
}

export function optDate(v: unknown, field: string): string | null {
  return v === null || v === undefined || v === "" ? null : date(v, field);
}

export function uuid(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v)) throw badRequest(`${field} must be a UUID.`);
  return v.toLowerCase();
}

export function wallet(v: unknown, field: string): string {
  if (typeof v !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(v)) throw badRequest(`${field} must be a Solana address.`);
  return v;
}

export function txSig(v: unknown): string {
  if (typeof v !== "string" || !/^[1-9A-HJ-NP-Za-km-z]{64,90}$/.test(v)) throw badRequest("txSignature must be a base58 transaction signature.");
  return v;
}

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
