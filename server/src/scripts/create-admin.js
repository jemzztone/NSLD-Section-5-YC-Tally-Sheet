import { parseArgs } from 'node:util';
import bcrypt from 'bcryptjs';
import { query, closePool } from '../db/pool.js';

// Usage: npm run create-admin -- --username <name> --password <password>
const { values } = parseArgs({ options: { username: { type: 'string' }, password: { type: 'string' } } });

async function main() {
  const username = values.username?.trim();
  const password = values.password;
  if (!username || username.length < 3) throw new Error('--username must be at least 3 characters');
  if (!password || password.length < 10) throw new Error('--password must be at least 10 characters');
  const hash = await bcrypt.hash(password, 12);
  await query(
    `INSERT INTO admins (username, password_hash) VALUES ($1, $2)
     ON CONFLICT (username) DO UPDATE SET password_hash = EXCLUDED.password_hash`,
    [username, hash],
  );
  console.log(`admin "${username}" saved`);
}

main()
  .then(() => closePool())
  .catch(async (e) => { console.error(e.message); await closePool(); process.exit(1); });
