import { Router } from 'express';
import { z } from 'zod';
import { query, withTransaction } from '../db/pool.js';
import { requireAdminOrFacilitator, actorOf } from '../middleware/auth.js';
import { notFound, badRequest } from '../middleware/errors.js';
import { audit } from '../services/audit.js';
import { ensureManualTallySchema } from '../services/manualTallySchema.js';
import { idParam } from './schemas.js';

const router = Router();
router.use(requireAdminOrFacilitator);
router.use(async (req, res, next) => {
  await ensureManualTallySchema({ query });
  next();
});

const eventCreate = z.object({
  name: z.string().trim().min(1, 'Event name is required').max(160),
  scope: z.enum(['team', 'church']),
  published: z.boolean().optional().default(true),
});

const eventUpdate = z.object({
  name: z.string().trim().min(1, 'Event name is required').max(160).optional(),
  scope: z.enum(['team', 'church']).optional(),
  published: z.boolean().optional(),
});

const scoresPut = z.object({
  scores: z.array(z.object({
    teamId: z.number().int().positive(),
    points: z.number().finite().min(0, 'Points must be 0 or greater').max(100000).nullable(),
    rankLabel: z.string().trim().max(40).optional().default(''),
  })).max(500),
});

function mapEvent(row, scoreRows = []) {
  const scores = {};
  for (const s of scoreRows) {
    scores[s.team_id] = {
      teamId: s.team_id,
      points: Number(s.points),
      rankLabel: s.rank_label || '',
    };
  }
  return {
    id: row.id,
    name: row.name,
    scope: row.scope,
    published: Boolean(row.published),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    scores,
  };
}

router.get('/', async (req, res) => {
  const [{ rows: events }, { rows: scores }] = await Promise.all([
    query('SELECT * FROM manual_tally_events ORDER BY created_at ASC, id ASC'),
    query('SELECT * FROM manual_tally_scores ORDER BY event_id ASC, team_id ASC'),
  ]);
  const byEvent = new Map();
  for (const s of scores) {
    if (!byEvent.has(s.event_id)) byEvent.set(s.event_id, []);
    byEvent.get(s.event_id).push(s);
  }
  res.json(events.map((e) => mapEvent(e, byEvent.get(e.id) || [])));
});

router.post('/', async (req, res) => {
  const body = eventCreate.parse(req.body);
  const { rows } = await query(
    'INSERT INTO manual_tally_events (name, scope, published) VALUES ($1, $2, $3) RETURNING *',
    [body.name, body.scope, body.published],
  );
  await audit({ query }, { actor: actorOf(req), action: 'manual_tally.created', details: body });
  res.status(201).json(mapEvent(rows[0], []));
});

router.patch('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'manual tally event id');
  const body = eventUpdate.parse(req.body);
  const { rows: existing } = await query('SELECT * FROM manual_tally_events WHERE id = $1', [id]);
  if (!existing[0]) throw notFound('Manual tally event not found');

  const nextName = body.name ?? existing[0].name;
  const nextScope = body.scope ?? existing[0].scope;
  const nextPublished = body.published ?? existing[0].published;

  const updated = await withTransaction(async (client) => {
    const { rows } = await client.query(
      `UPDATE manual_tally_events
          SET name = $1, scope = $2, published = $3, updated_at = now()
        WHERE id = $4
        RETURNING *`,
      [nextName, nextScope, nextPublished, id],
    );
    // If scope changed, clear scores belonging to teams from the previous scope.
    if (nextScope !== existing[0].scope) {
      await client.query(
        `DELETE FROM manual_tally_scores
          WHERE event_id = $1
            AND team_id NOT IN (SELECT id FROM teams WHERE scope = $2)`,
        [id, nextScope],
      );
    }
    const { rows: scoreRows } = await client.query(
      'SELECT * FROM manual_tally_scores WHERE event_id = $1 ORDER BY team_id ASC',
      [id],
    );
    await audit(client, { actor: actorOf(req), action: 'manual_tally.updated', details: { id, ...body } });
    return mapEvent(rows[0], scoreRows);
  });

  res.json(updated);
});

router.put('/:id/scores', async (req, res) => {
  const id = idParam(req.params.id, 'manual tally event id');
  const { scores } = scoresPut.parse(req.body);

  const result = await withTransaction(async (client) => {
    const { rows: eventRows } = await client.query('SELECT * FROM manual_tally_events WHERE id = $1', [id]);
    const event = eventRows[0];
    if (!event) throw notFound('Manual tally event not found');

    const { rows: validTeams } = await client.query('SELECT id FROM teams WHERE scope = $1', [event.scope]);
    const validTeamIds = new Set(validTeams.map((t) => t.id));

    const seenTeamIds = new Set();
    for (const s of scores) {
      if (seenTeamIds.has(s.teamId)) {
        throw badRequest(`Duplicate team ID ${s.teamId} in scores payload`);
      }
      seenTeamIds.add(s.teamId);
      if (!validTeamIds.has(s.teamId)) {
        throw badRequest(`Team ID ${s.teamId} does not belong to scope "${event.scope}"`);
      }
    }

    await client.query('DELETE FROM manual_tally_scores WHERE event_id = $1', [id]);
    for (const s of scores) {
      if (s.points === null) continue;
      await client.query(
        `INSERT INTO manual_tally_scores (event_id, team_id, points, rank_label, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [id, s.teamId, s.points, s.rankLabel || ''],
      );
    }

    const { rows: updatedEvent } = await client.query(
      'UPDATE manual_tally_events SET updated_at = now() WHERE id = $1 RETURNING *',
      [id],
    );
    const { rows: savedScores } = await client.query(
      'SELECT * FROM manual_tally_scores WHERE event_id = $1 ORDER BY team_id ASC',
      [id],
    );
    await audit(client, {
      actor: actorOf(req),
      action: 'manual_tally.scores_saved',
      details: { id, name: event.name, count: savedScores.length },
    });
    return mapEvent(updatedEvent[0], savedScores);
  });

  res.json(result);
});

router.delete('/:id', async (req, res) => {
  const id = idParam(req.params.id, 'manual tally event id');
  const { rows } = await query('DELETE FROM manual_tally_events WHERE id = $1 RETURNING id, name, scope', [id]);
  if (!rows[0]) throw notFound('Manual tally event not found');
  await audit({ query }, { actor: actorOf(req), action: 'manual_tally.deleted', details: rows[0] });
  res.json({ ok: true });
});

export default router;
