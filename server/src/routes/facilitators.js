import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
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

const idArray = z.array(z.number().int().positive()).max(500).optional().default([]);

const facilitatorCreate = z.object({
  username: z.string().trim().min(3, 'Username must be at least 3 characters').max(60)
    .regex(/^[A-Za-z0-9._-]+$/, 'Username may only contain letters, numbers, dots, underscores, or hyphens'),
  name: z.string().trim().max(120).optional().default(''),
  password: z.string().min(8, 'Password must be at least 8 characters').max(200),
  competitionIds: idArray,
  manualEventIds: idArray,
});

const assignmentsPut = z.object({
  competitionIds: idArray,
  manualEventIds: idArray,
});

const mapFac = (r, compIds = [], manualIds = []) => ({
  id: r.id,
  username: r.username,
  name: r.name,
  createdAt: r.created_at,
  competitionIds: compIds,
  manualEventIds: manualIds,
});

async function replaceAssignments(client, facilitatorId, competitionIds, manualEventIds) {
  await client.query('DELETE FROM facilitator_competitions WHERE facilitator_id = $1', [facilitatorId]);
  await client.query('DELETE FROM facilitator_manual_events WHERE facilitator_id = $1', [facilitatorId]);

  const uniqComps = [...new Set(competitionIds)];
  const uniqManuals = [...new Set(manualEventIds)];

  if (uniqComps.length > 0) {
    await client.query(
      `INSERT INTO facilitator_competitions (facilitator_id, competition_id)
       SELECT $1, id FROM competitions WHERE id = ANY($2::int[])
       ON CONFLICT DO NOTHING`,
      [facilitatorId, uniqComps],
    );
  }
  if (uniqManuals.length > 0) {
    await client.query(
      `INSERT INTO facilitator_manual_events (facilitator_id, event_id)
       SELECT $1, id FROM manual_tally_events WHERE id = ANY($2::int[])
       ON CONFLICT DO NOTHING`,
      [facilitatorId, uniqManuals],
    );
  }

  const [{ rows: cRows }, { rows: mRows }] = await Promise.all([
    client.query('SELECT competition_id FROM facilitator_competitions WHERE facilitator_id = $1 ORDER BY competition_id', [facilitatorId]),
    client.query('SELECT event_id FROM facilitator_manual_events WHERE facilitator_id = $1 ORDER BY event_id', [facilitatorId]),
  ]);
  return {
    competitionIds: cRows.map((x) => x.competition_id),
    manualEventIds: mRows.map((x) => x.event_id),
  };
}

router.get('/', async (req, res) => {
  const [{ rows: facs }, { rows: compLinks }, { rows: manualLinks }] = await Promise.all([
    query('SELECT id, username, name, created_at FROM facilitators ORDER BY created_at DESC, id DESC'),
    query('SELECT facilitator_id, competition_id FROM facilitator_competitions ORDER BY competition_id'),
    query('SELECT facilitator_id, event_id FROM facilitator_manual_events ORDER BY event_id'),
  ]);
  const compsByFac = new Map();
  for (const r of compLinks) {
    if (!compsByFac.has(r.facilitator_id)) compsByFac.set(r.facilitator_id, []);
    compsByFac.get(r.facilitator_id).push(r.competition_id);
  }
  const manualsByFac = new Map();
  for (const r of manualLinks) {
    if (!manualsByFac.has(r.facilitator_id)) manualsByFac.set(r.facilitator_id, []);
    manualsByFac.get(r.facilitator_id).push(r.event_id);
  }
  res.json(facs.map((f) => mapFac(f, compsByFac.get(f.id) || [], manualsByFac.get(f.id) || [])));
});

router.post('/', async (req, res) => {
  const body = facilitatorCreate.parse(req.body);
  const hash = await bcrypt.hash(body.password, 12);
  const created = await withTransaction(async (client) => {
    const { rows } = await client.query(
      'INSERT INTO facilitators (username, name, password_hash) VALUES ($1, $2, $3) RETURNING id, username, name, created_at',
      [body.username, body.name, hash],
    );
    const assigned = await replaceAssignments(client, rows[0].id, body.competitionIds, body.manualEventIds);
    await audit(client, {
      actor: actorOf(req),
      action: 'facilitator.created',
      details: { username: body.username, name: body.name, ...assigned },
    });
    return mapFac(rows[0], assigned.competitionIds, assigned.manualEventIds);
  });
  res.status(201).json(created);
});

router.put('/:id/assignments', async (req, res) => {
  const id = idParam(req.params.id, 'facilitator id');
  const body = assignmentsPut.parse(req.body);
  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query('SELECT id, username, name, created_at FROM facilitators WHERE id = $1', [id]);
    if (!rows[0]) throw notFound('Facilitator account not found');
    const assigned = await replaceAssignments(client, id, body.competitionIds, body.manualEventIds);
    await audit(client, {
      actor: actorOf(req),
      action: 'facilitator.assignments_updated',
      details: { id, username: rows[0].username, ...assigned },
    });
    return mapFac(rows[0], assigned.competitionIds, assigned.manualEventIds);
  });
  res.json(updated);
});

router.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'facilitator id');
  const { rows } = await query('DELETE FROM facilitators WHERE id = $1 RETURNING id, username', [id]);
  if (!rows[0]) throw notFound('Facilitator account not found');
  await audit({ query }, { actor: actorOf(req), action: 'facilitator.deleted', details: rows[0] });
  res.json({ ok: true });
});

export default router;
