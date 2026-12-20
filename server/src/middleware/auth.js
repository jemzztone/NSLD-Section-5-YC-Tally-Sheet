import crypto from 'node:crypto';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { query } from '../db/pool.js';
import { ensureFacilitatorSchema } from '../services/facilitatorSchema.js';
import { HttpError } from './errors.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I

export function generateAccessCode() {
  const bytes = crypto.randomBytes(8);
  let code = '';
  for (let i = 0; i < 8; i++) code += CODE_ALPHABET[bytes[i] % CODE_ALPHABET.length];
  return `${code.slice(0, 4)}-${code.slice(4)}`;
}

export function normalizeAccessCode(code) {
  return String(code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function hashAccessCode(code) {
  return crypto.createHmac('sha256', config.sessionSecret).update(normalizeAccessCode(code)).digest('hex');
}

export function setSession(res, payload) {
  const token = jwt.sign(payload, config.sessionSecret, { expiresIn: `${config.sessionHours}h` });
  res.cookie(config.cookieName, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.isProduction,
    maxAge: config.sessionHours * 3600 * 1000,
    path: '/',
  });
}

export function clearSession(res) {
  res.clearCookie(config.cookieName, { path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction });
}

function readSession(req) {
  const token = req.cookies?.[config.cookieName];
  if (!token) return null;
  try {
    return jwt.verify(token, config.sessionSecret);
  } catch {
    return null;
  }
}

/** Attach req.session (verified against the database) when present. */
export async function loadSession(req, res, next) {
  const s = readSession(req);
  req.session = null;
  if (!s) return next();
  try {
    if (s.role === 'admin') {
      const { rows } = await query('SELECT id, username, password_hash FROM admins WHERE id = $1', [s.sub]);
      const a = rows[0];
      // Changing an admin password invalidates existing admin sessions.
      if (a && a.password_hash && a.password_hash.slice(0, 16) === s.v) {
        req.session = { role: 'admin', adminId: a.id, username: a.username };
      }
    } else if (s.role === 'facilitator') {
      await ensureFacilitatorSchema({ query });
      const { rows } = await query('SELECT id, username, name, password_hash FROM facilitators WHERE id = $1', [s.sub]);
      const f = rows[0];
      if (f && f.password_hash && f.password_hash.slice(0, 16) === s.v) {
        req.session = { role: 'facilitator', facilitatorId: f.id, username: f.username, name: f.name };
      }
    } else if (s.role === 'judge') {
      const { rows } = await query(
        `SELECT j.id, j.judge_number, j.name, j.competition_id, j.access_code_hash
           FROM judges j WHERE j.id = $1`, [s.sub],
      );
      const j = rows[0];
      // Regenerating a code invalidates existing judge sessions.
      if (j && j.access_code_hash && j.access_code_hash.slice(0, 16) === s.v) {
        req.session = { role: 'judge', judgeId: j.id, judgeNumber: j.judge_number, judgeName: j.name, competitionId: j.competition_id };
      }
    }
    if (!req.session) clearSession(res);
    next();
  } catch (e) {
    next(e);
  }
}

export function requireAdmin(req, res, next) {
  if (req.session?.role !== 'admin') return next(new HttpError(401, 'Admin sign-in required'));
  next();
}

export function requireAdminOrFacilitator(req, res, next) {
  if (req.session?.role !== 'admin' && req.session?.role !== 'facilitator') {
    return next(new HttpError(401, 'Admin or Facilitator sign-in required'));
  }
  next();
}

export function requireJudge(req, res, next) {
  if (req.session?.role !== 'judge') return next(new HttpError(401, 'Judge sign-in required'));
  next();
}

export function actorOf(req) {
  if (req.session?.role === 'admin') return `admin:${req.session.username}`;
  if (req.session?.role === 'facilitator') return `facilitator:${req.session.username}`;
  if (req.session?.role === 'judge') return `judge:${req.session.judgeNumber}`;
  return 'system';
}
