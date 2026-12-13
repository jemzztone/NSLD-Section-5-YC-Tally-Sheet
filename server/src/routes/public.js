import { Router } from 'express';
import { query } from '../db/pool.js';
import { notFound } from '../middleware/errors.js';
import { idParam } from './schemas.js';

/** Public, read-only access to PUBLISHED results only. Per-judge scores are not exposed publicly. */
const router = Router();

router.get('/results', async (req, res) => {
  const { rows } = await query(
    `SELECT c.id, c.name, c.category, c.entry_type, r.finalized_at
       FROM competitions c JOIN result_snapshots r ON r.competition_id = c.id AND r.active
      WHERE c.status = 'published' ORDER BY r.finalized_at DESC`,
  );
  res.json(rows.map((r) => ({ id: r.id, name: r.name, category: r.category, entryType: r.entry_type, finalizedAt: r.finalized_at })));
});

router.get('/results/:id', async (req, res) => {
  const id = idParam(req.params.id);
  const { rows } = await query(
    `SELECT r.data, r.finalized_at FROM competitions c
       JOIN result_snapshots r ON r.competition_id = c.id AND r.active
      WHERE c.id = $1 AND c.status = 'published'`, [id],
  );
  if (!rows[0]) throw notFound('Results not found or not published');
  const d = rows[0].data;
  res.json({
    competition: d.competition,
    finalizedAt: rows[0].finalized_at,
    decimalPlaces: d.decimalPlaces,
    rankingOrder: d.rankingOrder,
    tieBreakMode: d.tieBreakMode,
    tieBreakCriteria: d.tieBreakCriteria,
    rows: d.rows.map((r) => ({
      rank: r.rank, name: r.name, affiliation: r.affiliation, displayScore: r.displayScore, tieBreakApplied: r.tieBreakApplied,
    })),
  });
});

export default router;
