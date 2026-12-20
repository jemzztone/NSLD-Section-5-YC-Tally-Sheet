import { Router } from 'express';
import { query, withTransaction } from '../db/pool.js';
import { badRequest, conflict, HttpError } from '../middleware/errors.js';
import { requireJudge, actorOf } from '../middleware/auth.js';
import { loadCompetition } from '../services/competitions.js';
import { audit } from '../services/audit.js';
import { scoreEntries, idParam } from './schemas.js';

const router = Router();
router.use(requireJudge);

async function sheetFor(db, session) {
  const comp = await loadCompetition(db, session.competitionId);
  const judge = comp.judges.find((j) => j.id === session.judgeId);
  const scoreRes = await db.query('SELECT contestant_id, criterion_id, value FROM scores WHERE judge_id = $1', [session.judgeId]);
  const subRes = await db.query(
    'SELECT contestant_id FROM judge_contestant_submissions WHERE judge_id = $1',
    [session.judgeId],
  );
  const submittedContestantIds = judge.submitted
    ? comp.contestants.map((c) => c.id)
    : subRes.rows.map((r) => r.contestant_id);
  return {
    competition: {
      id: comp.id, name: comp.name, description: comp.description, category: comp.category,
      entryType: comp.entryType, status: comp.status,
    },
    judge: { number: judge.number, name: judge.name, submitted: judge.submitted, submittedAt: judge.submittedAt },
    criteria: comp.criteria.map(({ id, code, name, description, maxScore, weight }) => ({ id, code, name, description, maxScore, weight })),
    contestants: comp.contestants,
    submittedContestantIds,
    scores: scoreRes.rows.map((r) => ({ contestantId: r.contestant_id, criterionId: r.criterion_id, value: r.value })),
  };
}

router.get('/sheet', async (req, res) => {
  res.json(await sheetFor({ query }, req.session));
});

router.put('/scores', async (req, res) => {
  const { entries } = scoreEntries.parse(req.body);
  const s = req.session;
  await withTransaction(async (db) => {
    const comp = await loadCompetition(db, s.competitionId, { forUpdate: true });
    if (comp.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
    const j = await db.query('SELECT submitted_at FROM judges WHERE id = $1 FOR UPDATE', [s.judgeId]);
    if (!j.rows[0]) throw new HttpError(401, 'Judge session is no longer valid');
    if (j.rows[0].submitted_at) throw conflict('Your score sheet has already been submitted');
    const lockedRes = await db.query(
      'SELECT contestant_id FROM judge_contestant_submissions WHERE judge_id = $1', [s.judgeId],
    );
    const lockedContestants = new Set(lockedRes.rows.map((r) => r.contestant_id));
    const criteria = new Map(comp.criteria.map((c) => [c.id, c]));
    const contestants = new Set(comp.contestants.map((c) => c.id));
    for (const e of entries) {
      const crit = criteria.get(e.criterionId);
      if (!crit || !contestants.has(e.contestantId)) throw badRequest('A score refers to an unknown contestant or criterion');
      if (lockedContestants.has(e.contestantId)) {
        throw conflict('Scores for this contestant have already been submitted and locked');
      }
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

router.post('/contestants/:contestantId/submit', async (req, res) => {
  const s = req.session;
  const contestantId = idParam(req.params.contestantId, 'contestant id');
  await withTransaction(async (db) => {
    const comp = await loadCompetition(db, s.competitionId, { forUpdate: true });
    if (comp.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
    const j = await db.query('SELECT submitted_at FROM judges WHERE id = $1 FOR UPDATE', [s.judgeId]);
    if (!j.rows[0]) throw new HttpError(401, 'Judge session is no longer valid');
    if (j.rows[0].submitted_at) throw conflict('Your score sheet has already been submitted');
    const ct = comp.contestants.find((c) => c.id === contestantId);
    if (!ct) throw badRequest('Contestant not found in this competition');
    if (!comp.criteria.length) throw conflict('No judging criteria configured');

    const { rows } = await db.query(
      `SELECT count(*)::int AS n FROM scores s
         JOIN criteria cr ON cr.id = s.criterion_id AND cr.competition_id = $3
        WHERE s.judge_id = $1 AND s.contestant_id = $2`,
      [s.judgeId, contestantId, comp.id],
    );
    if (rows[0].n !== comp.criteria.length) {
      throw conflict(`Please complete every criterion for "${ct.name}" before submitting (${rows[0].n} of ${comp.criteria.length} entered)`);
    }

    const inserted = await db.query(
      `INSERT INTO judge_contestant_submissions (judge_id, contestant_id) VALUES ($1, $2)
       ON CONFLICT (judge_id, contestant_id) DO NOTHING
       RETURNING contestant_id`,
      [s.judgeId, contestantId],
    );
    if (!comp.configLocked) {
      await db.query('UPDATE competitions SET config_locked = true, updated_at = now() WHERE id = $1', [comp.id]);
    }
    if (inserted.rowCount) {
      await audit(db, {
        competitionId: comp.id, actor: actorOf(req), action: 'contestant.scored',
        details: { judge: s.judgeNumber, contestantId, contestantName: ct.name },
      });
    }

    // If every contestant in this competition has now been submitted by this judge, finalize their sheet.
    const done = await db.query(
      `SELECT count(*)::int AS n FROM judge_contestant_submissions jcs
         JOIN contestants c ON c.id = jcs.contestant_id AND c.competition_id = $2
        WHERE jcs.judge_id = $1`,
      [s.judgeId, comp.id],
    );
    if (done.rows[0].n >= comp.contestants.length) {
      await db.query('UPDATE judges SET submitted_at = now() WHERE id = $1', [s.judgeId]);
      await audit(db, {
        competitionId: comp.id, actor: actorOf(req), action: 'sheet.submitted',
        details: { judge: s.judgeNumber, configVersion: comp.configVersion },
      });
    }
  });
  res.json(await sheetFor({ query }, s));
});

router.post('/submit', async (req, res) => {
  const s = req.session;
  await withTransaction(async (db) => {
    // Lock order: competition, then judge (same as admin configuration changes).
    const comp = await loadCompetition(db, s.competitionId, { forUpdate: true });
    if (comp.status !== 'open') throw new HttpError(403, 'This competition is not open for judging');
    const j = await db.query('SELECT submitted_at FROM judges WHERE id = $1 FOR UPDATE', [s.judgeId]);
    if (!j.rows[0]) throw new HttpError(401, 'Judge session is no longer valid');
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
    for (const ct of comp.contestants) {
      await db.query(
        'INSERT INTO judge_contestant_submissions (judge_id, contestant_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
        [s.judgeId, ct.id],
      );
    }
    await db.query('UPDATE judges SET submitted_at = now() WHERE id = $1', [s.judgeId]);
    if (!comp.configLocked) {
      await db.query('UPDATE competitions SET config_locked = true, updated_at = now() WHERE id = $1', [comp.id]);
    }
    await audit(db, { competitionId: comp.id, actor: actorOf(req), action: 'sheet.submitted', details: { judge: s.judgeNumber, configVersion: comp.configVersion } });
  });
  res.json(await sheetFor({ query }, s));
});

export default router;
