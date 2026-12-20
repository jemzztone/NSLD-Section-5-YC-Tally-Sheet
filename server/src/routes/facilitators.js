import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAdmin, actorOf } from '../middleware/auth.js';
import { notFound } from '../middleware/errors.js';
import { audit } from '../services/audit.js';
import { ensureFacilitatorSchema } from '../services/facilitatorSchema.js';
import { idParam } from './schemas.js';

const router = Router();
router.use(requireAdmin);
router.use(async (req, res, next) => {
  await ensureFacilitatorSchema({ query });
  next();
});

const facilitatorCreate = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores, or hyphens'),
  name: z.string().trim().max(120).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
});

const mapFac = (r) => ({ id: r.id, username: r.username, name: r.name, createdAt: r.created_at });

router.get('/', async (req, res) => {
  const { rows } = await query('SELECT id, username, name, created_at FROM facilitators ORDER BY created_at DESC, id DESC');
  res.json(rows.map(mapFac));
});

router.post('/', async (req, res) => {
  const body = facilitatorCreate.parse(req.body);
  const hash = await bcrypt.hash(body.password, 12);
  const { rows } = await query(
    'INSERT INTO facilitators (username, name, password_hash) VALUES ($1, $2, $3) RETURNING id, username, name, created_at',
    [body.username, body.name, hash],
  );
  await audit({ query }, { actor: actorOf(req), action: 'facilitator.created', details: { username: body.username, name: body.name } });
  res.status(201).json(mapFac(rows[0]));
});

router.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'facilitator id');
  const { rows } = await query('DELETE FROM facilitators WHERE id = $1 RETURNING id, username', [id]);
  if (!rows[0]) throw notFound('Facilitator account not found');
  await audit({ query }, { actor: actorOf(req), action: 'facilitator.deleted', details: rows[0] });
  res.json({ ok: true });
});

export default router;
