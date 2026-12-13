// Local development / test PostgreSQL (no Docker required) using embedded-postgres.
// Usage: npm run db:local   → postgres://tally:tally@localhost:54329/tally (and tally_test)
import EmbeddedPostgres from 'embedded-postgres';
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve('.local-db/data');
const port = Number(process.env.LOCAL_DB_PORT) || 54329;
const fresh = !fs.existsSync(path.join(dataDir, 'PG_VERSION'));

const pg = new EmbeddedPostgres({
  databaseDir: dataDir, user: 'tally', password: 'tally', port, persistent: true,
  onLog: () => {}, onError: (e) => console.error(String(e)),
});

if (fresh) await pg.initialise();
await pg.start();
for (const db of ['tally', 'tally_test']) {
  try { await pg.createDatabase(db); } catch { /* exists */ }
}
console.log(`Local PostgreSQL running: postgres://tally:tally@localhost:${port}/tally (test db: tally_test)`);

const stop = async () => { await pg.stop(); process.exit(0); };
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
setInterval(() => {}, 1 << 30);
