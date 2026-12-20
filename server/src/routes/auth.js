import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { ensureFacilitatorSchema } from '../services/facilitatorSchema.js';
import { HttpError } from '../middleware/errors.js';
import { setSession, clearSession, hashAccessCode, normalizeAccessCode } from '../middleware/auth.js';

const router = Router();

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: Number(process.env.LOGIN_RATE_LIMIT) || 20,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  message: { error: 'Too many sign-in attempts. Please wait a few minutes and try again.' },
});

// Constant-time-ish dummy hash matching admin bcrypt cost (12).
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', 12);

router.post('/admin/login', loginLimiter, async (req, res) => {
  const { username, password } = z.object({
    username: z.string().trim().min(1).max(60),
    password: z.string().min(1).max(200),
  }).parse(req.body);
  const { rows } = await query('SELECT id, username, password_hash FROM admins WHERE username = $1', [username]);
  const admin = rows[0];
  const ok = await bcrypt.compare(password, admin?.password_hash ?? DUMMY_HASH);
  if (!admin || !ok) throw new HttpError(401, 'Incorrect username or password');
  setSession(res, { role: 'admin', sub: admin.id, v: admin.password_hash.slice(0, 16) });
  res.json({ role: 'admin', username: admin.username });
});

router.post('/facilitator/login', loginLimiter, async (req, res) => {
  await ensureFacilitatorSchema({ query });
  const { username, password } = z.object({
    username: z.string().trim().min(1).max(60),
    password: z.string().min(1).max(200),
  }).parse(req.body);
  const { rows } = await query('SELECT id, username, name, password_hash FROM facilitators WHERE username = $1', [username]);
  const fac = rows[0];
  const ok = await bcrypt.compare(password, fac?.password_hash ?? DUMMY_HASH);
  if (!fac || !ok) throw new HttpError(401, 'Incorrect username or password');
  setSession(res, { role: 'facilitator', sub: fac.id, v: fac.password_hash.slice(0, 16) });
  res.json({ role: 'facilitator', username: fac.username, name: fac.name });
});

router.post('/judge/login', loginLimiter, async (req, res) => {
  const { code } = z.object({ code: z.string().trim().min(4).max(40) }).parse(req.body);
  if (normalizeAccessCode(code).length !== 8) throw new HttpError(401, 'Invalid access code');
  const hash = hashAccessCode(code);
  const { rows } = await query(
    `SELECT j.id, j.judge_number, j.name, c.id AS competition_id, c.name AS competition_name, c.status
       FROM judges j JOIN competitions c ON c.id = j.competition_id
      WHERE j.access_code_hash = $1`, [hash],
  );
  const j = rows[0];
  if (!j) throw new HttpError(401, 'Invalid access code');
  if (j.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
  setSession(res, { role: 'judge', sub: j.id, v: hash.slice(0, 16) });
  res.json({ role: 'judge', judgeNumber: j.judge_number, judgeName: j.name, competitionId: j.competition_id, competitionName: j.competition_name });
});

router.post('/logout', (req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

router.get('/me', (req, res) => {
  const s = req.session;
  if (!s) return res.json({ role: null });
  if (s.role === 'admin') return res.json({ role: 'admin', username: s.username });
  if (s.role === 'facilitator') return res.json({ role: 'facilitator', username: s.username, name: s.name });
  return res.json({ role: 'judge', judgeNumber: s.judgeNumber, judgeName: s.judgeName, competitionId: s.competitionId });
});

export default router;
