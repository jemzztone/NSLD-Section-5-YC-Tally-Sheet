import { Router } from 'express';
import { query } from '../db/pool.js';
import { notFound } from '../middleware/errors.js';
import { computeGeneralTally } from '../services/generalTally.js';
import { idParam } from './schemas.js';

/** Public, read-only access to PUBLISHED results and General Tally Sheet only. */
const router = Router();

router.get('/general-tally', async (req, res) => {
  res.json(await computeGeneralTally({ query }));
});

router.get('/results', async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.name, c.category, c.entry_type, c.scope, c.rank_points, r.finalized_at
       FROM competitions c JOIN result_snapshots r ON r.competition_id = c.id AND r.active
      WHERE c.status = 'published' ORDER BY r.finalized_at DESC`,
  );
  res.json(rows.map((r) => ({
    id: r.id, name: r.name, category: r.category, entryType: r.entry_type,
    scope: r.scope, rankPoints: r.rank_points || {}, finalizedAt: r.finalized_at,
  })));
});

router.get('/results/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const { rows } = await query(
    `SELECT c.scope, c.rank_points, r.data, r.finalized_at FROM competitions c
       JOIN result_snapshots r ON r.competition_id = c.id AND r.active
      WHERE c.id = $1 AND c.status = 'published'`, [id],
  );
  if (!rows[0]) throw notFound('Results not found or not published');
  const d = rows[0].data;
  const rp = rows[0].rank_points || {};
  res.json({
    competition: { ...d.competition, scope: rows[0].scope },
    finalizedAt: rows[0].finalized_at,
    decimalPlaces: d.decimalPlaces,
    rankingOrder: d.rankingOrder,
    tieBreakMode: d.tieBreakMode,
    tieBreakCriteria: d.tieBreakCriteria,
    rankPoints: rp,
    rows: d.rows.map((r) => ({
      rank: r.rank, name: r.name, affiliation: r.affiliation, teamName: r.teamName ?? null,
      displayScore: r.displayScore, tieBreakApplied: r.tieBreakApplied,
      earnedPoints: r.rank !== null && rp[String(r.rank)] !== undefined ? Number(rp[String(r.rank)]) : null,
    })),
  });
});

export default router;
