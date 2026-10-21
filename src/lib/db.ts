import { Pool, types, type PoolClient, type QueryResultRow } from 'pg';

// DATE as 'YYYY-MM-DD' (no timezone shifts), NUMERIC and COUNT as numbers.
types.setTypeParser(1082, (v: string) => v);
types.setTypeParser(1700, (v: string) => parseFloat(v));
types.setTypeParser(20, (v: string) => parseInt(v, 10));

export type Db = Pool | PoolClient;

const g = globalThis as unknown as { __ecPool?: Pool };

export function pool(): Pool {
  if (!g.__ecPool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set. Copy .env.example to .env.local and fill it in.');
    g.__ecPool = new Pool({ connectionString: process.env.DATABASE_URL, max: Number(process.env.DB_POOL_MAX || 5), idleTimeoutMillis: 10_000 });
  }
  return g.__ecPool;
}

export async function q<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = [], db: Db = pool()): Promise<T[]> {
  return (await db.query<T>(text, params)).rows;
}

export async function one<T extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = [], db: Db = pool()): Promise<T | null> {
  return (await q<T>(text, params, db))[0] ?? null;
}

export async function tx<T>(fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query('BEGIN');
    const out = await fn(c);
    await c.query('COMMIT');
    return out;
  } catch (e) {
    try { await c.query('ROLLBACK'); } catch { /* connection already broken */ }
    throw e;
  } finally {
    c.release();
  }
}
