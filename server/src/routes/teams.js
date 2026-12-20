import { Router } from 'express';
import { z } from 'zod';
import { query } from '../db/pool.js';
import { requireAdminOrFacilitator, actorOf } from '../middleware/auth.js';
import { notFound } from '../middleware/errors.js';
import { audit } from '../services/audit.js';
import { idParam } from './schemas.js';

const router = Router();
router.use(requireAdminOrFacilitator);

const teamCreate = z.object({
  name: z.string().trim().min(1, 'Name is required').max(160),
  scope: z.enum(['team', 'church']),
});

const teamUpdate = z.object({
  name: z.string().trim().min(1, 'Name is required').max(160),
});

const mapTeam = (r) => ({ id: r.id, name: r.name, scope: r.scope, createdAt: r.created_at });

router.get('/', async (req, res) => {
  const scope = req.query.scope;
  const { rows } = scope === 'team' || scope === 'church'
    ? await query('SELECT * FROM teams WHERE scope = $1 ORDER BY name ASC, id ASC', [scope])
    : await query('SELECT * FROM teams ORDER BY scope ASC, name ASC, id ASC');
  res.json(rows.map(mapTeam));
});

router.post('/', async (req, res) => {
  const body = teamCreate.parse(req.body);
  const { rows } = await query(
    'INSERT INTO teams (name, scope) VALUES ($1, $2) RETURNING *',
    [body.name, body.scope],
  );
  await audit({ query }, { actor: actorOf(req), action: 'team.created', details: body });
  res.status(201).json(mapTeam(rows[0]));
});

router.patch('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'team id');
  const { name } = teamUpdate.parse(req.body);
  const { rows } = await query('UPDATE teams SET name = $1 WHERE id = $2 RETURNING *', [name, id]);
  if (!rows[0]) throw notFound('Team or Local Church not found');
  await audit({ query }, { actor: actorOf(req), action: 'team.updated', details: { id, name } });
  res.json(mapTeam(rows[0]));
});

router.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'team id');
  const { rows } = await query('DELETE FROM teams WHERE id = $1 RETURNING id, name, scope', [id]);
  if (!rows[0]) throw notFound('Team or Local Church not found');
  await audit({ query }, { actor: actorOf(req), action: 'team.deleted', details: rows[0] });
  res.json({ ok: true });
});

export default router;
