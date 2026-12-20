import pg from 'pg';
import { config } from '../config.js';

// Return NUMERIC as JS numbers (scores are small, 4 decimal places max).
pg.types.setTypeParser(1700, (v) => (v === null ? null : Number(v)));

let pool;

export function getPool() {
  if (!pool) {
    if (!config.databaseUrl) throw new Error('DATABASE_URL is not configured');
    const url = config.databaseUrl;
    const local = /@(localhost|127\.0\.0\.1)[:/]/.test(url);
    pool = new pg.Pool({
      connectionString: url,
      ssl: local || /sslmode=disable/.test(url) ? false : { rejectUnauthorized: true },
      max: Number(process.env.PG_POOL_MAX) || (process.env.VERCEL ? 3 : 10),
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 10_000,
    });
    pool.on('error', (err) => {
      console.error('Unexpected idle PostgreSQL client error:', err.message);
    });
  }
  return pool;
}

export async function closePool() {
  if (pool) { await pool.end(); pool = undefined; }
}

export function query(text, params) {
  return getPool().query(text, params);
}

/** Run fn(client) inside a transaction. */
export async function withTransaction(fn) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (e) {
    await client.query('ROLLBACK').catch(() => {});
    throw e;
  } finally {
    client.release();
  }
}
