import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { badRequest, conflict, HttpError } from '../middleware/errors.js';
import { requireJudge, actorOf } from '../middleware/auth.js';
import { loadCompetition } from '../services/competitions.js';
import { audit } from '../services/audit.js';
import { scoreEntries } from './schemas.js';

const router = Router();
router.use(requireJudge);

async function sheetFor(db, session) {
  const comp = await loadCompetition(db, session.competitionId);
  const judge = comp.judges.find((j) => j.id === session.judgeId);
  const { rows } = await db.query('SELECT contestant_id, criterion_id, value FROM scores WHERE judge_id = $1', [session.judgeId]);
  return {
    competition: {
      id: comp.id, name: comp.name, description: comp.description, category: comp.category,
      entryType: comp.entryType, status: comp.status,
    },
    judge: { number: judge.number, name: judge.name, submitted: judge.submitted, submittedAt: judge.submittedAt },
    criteria: comp.criteria.map(({ id, code, name, description, maxScore, weight }) => ({ id, code, name, description, maxScore, weight })),
    contestants: comp.contestants,
    scores: rows.map((r) => ({ contestantId: r.contestant_id, criterionId: r.criterion_id, value: r.value })),
  };
}

router.get('/sheet', async (req, res) => {
  res.json(await sheetFor({ query }, req.session));
});

router.put('/scores', async (req, res) => {
  const { entries } = scoreEntries.parse(req.body);
  const s = req.session;
  await withTransaction(async (db) => {
    const j = await db.query('SELECT submitted_at FROM judges WHERE id = $1 FOR UPDATE', [s.judgeId]);
    if (j.rows[0].submitted_at) throw conflict('Your score sheet has already been submitted');
    const comp = await loadCompetition(db, s.competitionId);
    if (comp.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
    const criteria = new Map(comp.criteria.map((c) => [c.id, c]));
    const contestants = new Set(comp.contestants.map((c) => c.id));
    for (const e of entries) {
      const crit = criteria.get(e.criterionId);
      if (!crit || !contestants.has(e.contestantId)) throw badRequest('A score refers to an unknown contestant or criterion');
      if (e.value !== null && e.value > crit.maxScore) {
        throw badRequest(`Score for "${crit.name}" must be between 0 and ${crit.maxScore}`);
      }
    }
    for (const e of entries) {
      if (e.value === null) {
        await db.query('DELETE FROM scores WHERE judge_id = $1 AND contestant_id = $2 AND criterion_id = $3', [s.judgeId, e.contestantId, e.criterionId]);
      } else {
        await db.query(
          `INSERT INTO scores (judge_id, contestant_id, criterion_id, value) VALUES ($1, $2, $3, $4)
           ON CONFLICT (judge_id, contestant_id, criterion_id) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
          [s.judgeId, e.contestantId, e.criterionId, e.value],
        );
      }
    }
  });
  res.json({ ok: true, savedAt: new Date().toISOString() });
});

router.post('/submit', async (req, res) => {
  const s = req.session;
  await withTransaction(async (db) => {
    // Lock order: competition, then judge (same as admin configuration changes).
    const comp = await loadCompetition(db, s.competitionId, { forUpdate: true });
    if (comp.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
    const j = await db.query('SELECT submitted_at FROM judges WHERE id = $1 FOR UPDATE', [s.judgeId]);
    if (j.rows[0].submitted_at) throw conflict('Your score sheet has already been submitted');
    const { rows } = await db.query(
      `SELECT count(*)::int AS n FROM scores s
         JOIN contestants ct ON ct.id = s.contestant_id AND ct.competition_id = $2
         JOIN criteria cr ON cr.id = s.criterion_id AND cr.competition_id = $2
        WHERE s.judge_id = $1`, [s.judgeId, comp.id],
    );
    const expected = comp.contestants.length * comp.criteria.length;
    if (!expected) throw conflict('This score sheet has nothing to score yet');
    if (rows[0].n !== expected) throw conflict(`Please complete every score before submitting (${rows[0].n} of ${expected} entered)`);
    await db.query('UPDATE judges SET submitted_at = now() WHERE id = $1', [s.judgeId]);
    if (!comp.configLocked) {
      await db.query('UPDATE competitions SET config_locked = true, updated_at = now() WHERE id = $1', [comp.id]);
    }
    await audit(db, { competitionId: comp.id, actor: actorOf(req), action: 'sheet.submitted', details: { judge: s.judgeNumber, configVersion: comp.configVersion } });
  });
  res.json(await sheetFor({ query }, s));
});

export default router;
