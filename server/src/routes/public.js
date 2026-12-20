import { Router } from 'express';
import { effectiveRankPoints, pointsForRank } from '@tally/shared';
import { query } from '../db/pool.js';
import { notFound } from '../middleware/errors.js';
import { computeGeneralTally } from '../services/generalTally.js';
import { ensureManualTallySchema } from '../services/manualTallySchema.js';
import { idParam } from './schemas.js';

/** Public, read-only access to PUBLISHED results and General Tally Sheet only. */
const router = Router();

router.get('/general-tally', async (req, res) => {
  res.json(await computeGeneralTally({ query }));
});

router.get('/results', async (req, res) => {
  await ensureManualTallySchema({ query });
  const [{ rows: judgedRows }, { rows: manualRows }] = await Promise.all([
    query(
      `SELECT c.id, c.name, c.category, c.entry_type, c.scope, c.rank_points, r.finalized_at
         FROM competitions c JOIN result_snapshots r ON r.competition_id = c.id AND r.active
        WHERE c.status = 'published' ORDER BY r.finalized_at DESC`,
    ),
    query(
      `SELECT id, name, scope, updated_at
         FROM manual_tally_events
        WHERE published = true
        ORDER BY updated_at DESC, id DESC`,
    ),
  ]);

  const combined = [
    ...judgedRows.map((r) => ({
      id: r.id,
      name: r.name,
      category: r.category,
      entryType: r.entry_type,
      scope: r.scope,
      rankPoints: effectiveRankPoints(r.rank_points, r.scope),
      finalizedAt: r.finalized_at,
      isManual: false,
    })),
    ...manualRows.map((m) => ({
      id: `manual-${m.id}`,
      name: m.name,
      category: m.scope === 'church' ? 'Per Local Church' : 'Per Team',
      entryType: 'group',
      scope: m.scope,
      rankPoints: {},
      finalizedAt: m.updated_at,
      isManual: true,
    })),
  ].sort((a, b) => new Date(b.finalizedAt) - new Date(a.finalizedAt));

  res.json(combined);
});

router.get('/results/:id', async (req, res) => {
  const manualMatch = /^manual-(\d+)$/.exec(String(req.params.id || ''));
  if (manualMatch) {
    await ensureManualTallySchema({ query });
    const manualId = idParam(manualMatch[1], 'manual tally event id');
    const { rows: evRows } = await query(
      `SELECT id, name, scope, updated_at
         FROM manual_tally_events
        WHERE id = $1 AND published = true`,
      [manualId],
    );
    if (!evRows[0]) throw notFound('Results not found or not published');
    const ev = evRows[0];

    const { rows: scoreRows } = await query(
      `SELECT t.id AS team_id, t.name AS team_name, s.points
         FROM manual_tally_scores s
         JOIN teams t ON t.id = s.team_id
        WHERE s.event_id = $1
        ORDER BY s.points DESC, t.name ASC`,
      [manualId],
    );

    const ranked = scoreRows.map((s) => ({
      teamId: s.team_id,
      name: s.team_name,
      points: Number(s.points),
    }));
    for (let i = 0; i < ranked.length; i++) {
      if (i > 0 && ranked[i].points === ranked[i - 1].points) {
        ranked[i].rank = ranked[i - 1].rank;
      } else {
        ranked[i].rank = i + 1;
      }
    }

    return res.json({
      competition: {
        id: `manual-${ev.id}`,
        name: ev.name,
        category: ev.scope === 'church' ? 'Per Local Church' : 'Per Team',
        entryType: 'group',
        scope: ev.scope,
        description: '',
      },
      isManual: true,
      finalizedAt: ev.updated_at,
      decimalPlaces: 0,
      rankingOrder: 'desc',
      tieBreakMode: 'shared',
      tieBreakCriteria: [],
      rankPoints: {},
      rows: ranked.map((r) => ({
        rank: r.rank,
        name: r.name,
        affiliation: '',
        teamName: r.name,
        displayScore: r.points,
        tieBreakApplied: false,
        earnedPoints: r.points,
      })),
    });
  }

  const id = idParam(req.params.id);
  const { rows } = await query(
    `SELECT c.scope, c.rank_points, r.data, r.finalized_at FROM competitions c
       JOIN result_snapshots r ON r.competition_id = c.id AND r.active
      WHERE c.id = $1 AND c.status = 'published'`, [id],
  );
  if (!rows[0]) throw notFound('Results not found or not published');
  const d = rows[0].data;
  const scope = rows[0].scope;
  const rp = effectiveRankPoints(rows[0].rank_points, scope);
  res.json({
    competition: { ...d.competition, scope },
    isManual: false,
    finalizedAt: rows[0].finalized_at,
    decimalPlaces: d.decimalPlaces,
    rankingOrder: d.rankingOrder,
    tieBreakMode: d.tieBreakMode,
    tieBreakCriteria: d.tieBreakCriteria,
    rankPoints: rp,
    rows: d.rows.map((r) => ({
      rank: r.rank, name: r.name, affiliation: r.affiliation, teamName: r.teamName ?? null,
      displayScore: r.displayScore, tieBreakApplied: r.tieBreakApplied,
      earnedPoints: r.teamId && r.rank !== null ? pointsForRank(r.rank, rows[0].rank_points, scope) : null,
    })),
  });
});

export default router;
