// Database access. Owner: C
// - Production: connects to Supabase PostgreSQL with DATABASE_URL (server only) through a pg Pool.
// - Tests: setDbForTests() plugs in pglite (in-memory Postgres).
// Date columns are read as ::text in SQL to avoid time-zone conversion.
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
    // Supabase requires TLS. For a local Postgres, set DATABASE_SSL=false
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

/** Tests only: plug in another Db implementation */
export function setDbForTests(next: Db | null) {
  db = next;
}
