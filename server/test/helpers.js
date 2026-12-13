import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app.js';
import { getPool } from '../src/db/pool.js';
import { runMigrations } from '../src/db/migrate.js';

export const ADMIN = { username: 'admin-test', password: 'correct-horse-battery' };

export async function resetDatabase() {
  const pool = getPool();
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
  await runMigrations({ log: () => {} });
  await pool.query('INSERT INTO admins (username, password_hash) VALUES ($1, $2)', [ADMIN.username, await bcrypt.hash(ADMIN.password, 4)]);
}

export const app = createApp();

export async function adminAgent() {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/admin/login').send(ADMIN);
  if (r.status !== 200) throw new Error(`admin login failed: ${r.status}`);
  return agent;
}

export async function judgeAgent(code) {
  const agent = request.agent(app);
  const r = await agent.post('/api/auth/judge/login').send({ code });
  if (r.status !== 200) throw new Error(`judge login failed: ${r.status} ${JSON.stringify(r.body)}`);
  return agent;
}

/** Create a fully configured competition. Returns { comp, codes } */
export async function setupCompetition(admin, {
  name = 'Competition', judges = 3, criteria = [{ name: 'A', maxScore: 50 }, { name: 'B', maxScore: 50 }],
  contestants = ['P1', 'P2', 'P3'], formula = 'avg(J1, J2, J3)', open = true, extra = {},
} = {}) {
  let r = await admin.post('/api/competitions').send({ name, entryType: 'individual' });
  const id = r.body.id;
  for (const c of criteria) await admin.post(`/api/competitions/${id}/criteria`).send(c).expect(201);
  await admin.put(`/api/competitions/${id}/judges`).send({ count: judges }).expect(200);
  await admin.post(`/api/competitions/${id}/contestants/bulk`).send({ entries: contestants.map((n) => ({ name: n })) }).expect(201);
  if (Object.keys(extra).length) await admin.patch(`/api/competitions/${id}`).send(extra).expect(200);
  r = await admin.put(`/api/competitions/${id}/formula`).send({ formula, mode: 'manual' });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  r = await admin.post(`/api/competitions/${id}/judges/codes`).send({});
  const codes = Object.fromEntries(r.body.issuedCodes.map((c) => [c.number, c.code]));
  if (open) await admin.post(`/api/competitions/${id}/open`).send({}).expect(200);
  const comp = (await admin.get(`/api/competitions/${id}`)).body;
  return { comp, codes };
}

/** Judge fills sheet: scores[contestantName][criterionName] = value; then optionally submits. */
export async function fillSheet(code, scores, { submit = true } = {}) {
  const agent = await judgeAgent(code);
  const sheet = (await agent.get('/api/judge/sheet')).body;
  const entries = [];
  for (const ct of sheet.contestants) {
    for (const cr of sheet.criteria) {
      entries.push({ contestantId: ct.id, criterionId: cr.id, value: scores[ct.name][cr.name] });
    }
  }
  const r = await agent.put('/api/judge/scores').send({ entries });
  if (r.status !== 200) throw new Error(JSON.stringify(r.body));
  if (submit) {
    const s = await agent.post('/api/judge/submit').send({});
    if (s.status !== 200) throw new Error(JSON.stringify(s.body));
  }
  return agent;
}
