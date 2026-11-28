// DB 접근. 소유자: C
// - 운영: Supabase PostgreSQL에 DATABASE_URL(서버 전용)로 접속 (pg Pool).
// - 테스트: setDbForTests()로 pglite(메모리 Postgres)를 끼운다.
// 날짜(date) 컬럼은 SQL에서 ::text로 읽어 시간대 변환을 피한다.
import { Pool } from "pg";

export interface Db {
  query<T = Record<string, unknown>>(text: string, params?: unknown[]): Promise<T[]>;
}

let db: Db | null = null;

export function dbConfigured(): boolean {
  return db !== null || !!process.env.DATABASE_URL;
}

export function getDb(): Db {
  if (db) return db;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error("DATABASE_URL is not configured");
  const pool = new Pool({
    connectionString: url,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    // Supabase는 TLS 필수. 로컬 Postgres는 DATABASE_SSL=false
    ssl: process.env.DATABASE_SSL === "false" ? undefined : { rejectUnauthorized: false },
  });
  db = {
    async query<T>(text: string, params?: unknown[]) {
      const res = await pool.query(text, params as unknown[]);
      return res.rows as T[];
    },
  };
  return db;
}

/** 테스트 전용: 다른 Db 구현을 끼운다 */
export function setDbForTests(next: Db | null) {
  db = next;
}
