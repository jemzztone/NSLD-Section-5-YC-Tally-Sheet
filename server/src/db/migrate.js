import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import bcrypt from 'bcryptjs';
import { getPool, closePool } from './pool.js';

const MIGRATIONS_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../migrations');

/** Apply pending SQL migrations in filename order. Each migration runs in its own transaction. */
export async function runMigrations({ log = console.log } = {}) {
  const pool = getPool();
  const client = await pool.connect();
  try {
    // Serialize concurrent migrators.
    await client.query('SELECT pg_advisory_lock(727001)');
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT now())`);
    const { rows } = await client.query('SELECT name FROM schema_migrations');
    const applied = new Set(rows.map((r) => r.name));
    const files = (await fs.readdir(MIGRATIONS_DIR)).filter((f) => /^\d+_.+\.sql$/.test(f)).sort();
    const ran = [];
    for (const file of files) {
      if (applied.has(file)) continue;
      const sql = await fs.readFile(path.join(MIGRATIONS_DIR, file), 'utf8');
      try {
        await client.query('BEGIN');
        await client.query(sql);
        await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw new Error(`Migration ${file} failed: ${e.message}`, { cause: e });
      }
      ran.push(file);
      log(`applied ${file}`);
    }
    if (!ran.length) log('database is up to date');
    await bootstrapAdmin(client, log);
    return ran;
  } finally {
    await client.query('SELECT pg_advisory_unlock(727001)').catch(() => {});
    client.release();
  }
}

/** Create the first admin from ADMIN_USERNAME / ADMIN_PASSWORD when no admin exists yet. */
async function bootstrapAdmin(client, log) {
  const { ADMIN_USERNAME, ADMIN_PASSWORD } = process.env;
  if (!ADMIN_USERNAME || !ADMIN_PASSWORD) return;
  const { rows } = await client.query('SELECT count(*)::int AS n FROM admins');
  if (rows[0].n > 0) return;
  if (ADMIN_PASSWORD.length < 10) throw new Error('ADMIN_PASSWORD must be at least 10 characters');
  const hash = await bcrypt.hash(ADMIN_PASSWORD, 12);
  await client.query('INSERT INTO admins (username, password_hash) VALUES ($1, $2)', [ADMIN_USERNAME.trim(), hash]);
  log(`created initial admin "${ADMIN_USERNAME.trim()}"`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  runMigrations()
    .then(() => closePool())
    .catch(async (e) => { console.error(e.message); await closePool(); process.exit(1); });
}
