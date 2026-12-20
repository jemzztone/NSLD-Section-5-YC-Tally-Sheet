import { Router } from 'express';
import { validateFormula, DEFAULT_GENERAL_AVERAGE_FORMULA, effectiveRankPoints } from '@tally/shared';
import { query, withTransaction } from '../db/pool.js';
import { badRequest, conflict, notFound, HttpError } from '../middleware/errors.js';
import { requireAdmin, requireAdminOrFacilitator, actorOf, generateAccessCode, hashAccessCode } from '../middleware/auth.js';
import { loadCompetition, catalogFor, mapCompetition } from '../services/competitions.js';
import { ensureFacilitatorSchema } from '../services/facilitatorSchema.js';
import { checkConfiguration } from '../services/readiness.js';
import { computeTally } from '../services/tally.js';
import { audit } from '../services/audit.js';
import * as S from './schemas.js';

const router = Router();
// Facilitators may only view/manage contestants for competitions explicitly assigned to them; all other routes require Admin.
router.use(async (req, res, next) => {
  const isList = req.method === 'GET' && req.path === '/';
  const singleMatch = /^\/(\d+)(\/contestants(?:\/.*)?)?$/.exec(req.path);
  const isAllowedSingle = Boolean(singleMatch && (singleMatch[2] || req.method === 'GET'));

  if (!isList && !isAllowedSingle) return requireAdmin(req, res, next);
  return requireAdminOrFacilitator(req, res, async (err) => {
    if (err) return next(err);
    if (req.session.role === 'facilitator') {
      await ensureFacilitatorSchema({ query });
      if (singleMatch) {
        const compId = S.idParam(singleMatch[1]);
        const { rows } = await query(
          'SELECT 1 FROM facilitator_competitions WHERE facilitator_id = $1 AND competition_id = $2',
          [req.session.facilitatorId, compId],
        );
        if (!rows[0]) return next(new HttpError(403, 'You are not assigned to this competition'));
      }
    }
    return next();
  });
});

const FINAL = new Set(['finalized', 'published']);

function assertNotFinalized(comp) {
  if (FINAL.has(comp.status)) throw conflict('Results are finalized. Reopen the competition to make changes.');
}

function assertConfigEditable(comp) {
  assertNotFinalized(comp);
  if (comp.configLocked) {
    throw conflict('The scoring configuration is locked because score sheets have been submitted. Unlock it to make changes.');
  }
}

const bumpVersion = (db, id) => db.query(
  'UPDATE competitions SET config_version = config_version + 1, updated_at = now() WHERE id = $1', [id],
);
const touch = (db, id) => db.query('UPDATE competitions SET updated_at = now() WHERE id = $1', [id]);

async function respondFull(res, db, id, status = 200, extra = {}) {
  const comp = await loadCompetition(db, id);
  res.status(status).json({ ...comp, readiness: checkConfiguration(comp), ...extra });
}

/** Run a write inside a transaction with the competition row locked. */
const mutate = (req, fn) => withTransaction(async (db) => {
  const id = S.idParam(req.params.id);
  const comp = await loadCompetition(db, id, { forUpdate: true });
  return fn(db, comp, id);
});

/* ---------------- Competitions ---------------- */

router.get('/', async (req, res) => {
  const isFac = req.session.role === 'facilitator';
  const { rows } = isFac
    ? await query(
      `SELECT c.*,
        (SELECT count(*)::int FROM criteria WHERE competition_id = c.id) AS criteria_count,
        (SELECT count(*)::int FROM contestants WHERE competition_id = c.id) AS contestant_count,
        (SELECT count(*)::int FROM judges WHERE competition_id = c.id AND submitted_at IS NOT NULL) AS submitted_count
      FROM competitions c
      JOIN facilitator_competitions fc ON fc.competition_id = c.id
      WHERE fc.facilitator_id = $1
      ORDER BY c.created_at DESC, c.id DESC`,
      [req.session.facilitatorId],
    )
    : await query(`
      SELECT c.*,
        (SELECT count(*)::int FROM criteria WHERE competition_id = c.id) AS criteria_count,
        (SELECT count(*)::int FROM contestants WHERE competition_id = c.id) AS contestant_count,
        (SELECT count(*)::int FROM judges WHERE competition_id = c.id AND submitted_at IS NOT NULL) AS submitted_count
      FROM competitions c ORDER BY c.created_at DESC, c.id DESC`);
  res.json(rows.map((r) => ({
    ...mapCompetition(r),
    criteriaCount: r.criteria_count, contestantCount: r.contestant_count, submittedCount: r.submitted_count,
  })));
});

router.post('/', async (req, res) => {
  const body = S.competitionCreate.parse(req.body);
  const id = await withTransaction(async (db) => {
    const initialRankPoints = effectiveRankPoints(body.rankPoints, body.scope);
    const { rows } = await db.query(
      `INSERT INTO competitions (name, description, category, entry_type, scope, rank_points, formula, formula_mode, decimal_places)
       VALUES ($1, $2, $3, $4, $5, $6, $7, 'builder', 2) RETURNING id`,
      [body.name, body.description, body.category, body.entryType, body.scope, JSON.stringify(initialRankPoints), DEFAULT_GENERAL_AVERAGE_FORMULA],
    );
    await audit(db, { competitionId: rows[0].id, actor: actorOf(req), action: 'competition.created', details: { name: body.name, scope: body.scope } });
    return rows[0].id;
  });
  await respondFull(res, { query }, id, 201);
});

router.get('/:id', async (req, res) => {
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.patch('/:id', async (req, res) => {
  const body = S.competitionUpdate.parse(req.body);
  await mutate(req, async (db, comp, id) => {
    const changedKeys = Object.keys(body).filter((k) => body[k] !== undefined);
    const rankPointsOnly = changedKeys.length > 0 && changedKeys.every((k) => k === 'rankPoints');
    if (!rankPointsOnly) assertNotFinalized(comp);
    const scoring = ['rankingOrder', 'tieBreakMode', 'tieBreakCriteria', 'decimalPlaces'].filter((k) => body[k] !== undefined);
    if (scoring.length) assertConfigEditable(comp);
    if (body.tieBreakCriteria) {
      const ids = new Set(comp.criteria.map((c) => c.id));
      if (body.tieBreakCriteria.some((c) => !ids.has(c))) throw badRequest('Tie-break criteria must belong to this competition');
      if (new Set(body.tieBreakCriteria).size !== body.tieBreakCriteria.length) throw badRequest('Tie-break criteria must not repeat');
    }
    const cols = {
      name: 'name', description: 'description', category: 'category', entryType: 'entry_type',
      scope: 'scope', rankPoints: 'rank_points',
      rankingOrder: 'ranking_order', tieBreakMode: 'tie_break_mode', tieBreakCriteria: 'tie_break_criteria', decimalPlaces: 'decimal_places',
    };
    const sets = [];
    const params = [];
    for (const [k, col] of Object.entries(cols)) {
      if (body[k] !== undefined) {
        params.push(k === 'rankPoints' ? JSON.stringify(body[k]) : body[k]);
        sets.push(`${col} = $${params.length}`);
      }
    }
    if (!sets.length) return;
    if (body.scope && body.scope !== comp.scope) {
      // Clear contestant team links when switching between Team Events and Local Church Competitions.
      await db.query('UPDATE contestants SET team_id = NULL WHERE competition_id = $1', [id]);
    }
    if (scoring.length) sets.push('config_version = config_version + 1');
    params.push(id);
    await db.query(`UPDATE competitions SET ${sets.join(', ')}, updated_at = now() WHERE id = $${params.length}`, params);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'competition.updated', details: body });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.delete('/:id', async (req, res) => {
  S.confirmInput.parse(req.body ?? {});
  await mutate(req, async (db, comp, id) => {
    await db.query('DELETE FROM competitions WHERE id = $1', [id]);
    await audit(db, { actor: actorOf(req), action: 'competition.deleted', details: { id, name: comp.name } });
  });
  res.json({ ok: true });
});

/* ---------------- Criteria ---------------- */

router.post('/:id/criteria', async (req, res) => {
  const body = S.criterionInput.parse(req.body);
  await mutate(req, async (db, comp, id) => {
    assertConfigEditable(comp);
    const { rows } = await db.query(
      'UPDATE competitions SET next_criterion_number = next_criterion_number + 1 WHERE id = $1 RETURNING next_criterion_number - 1 AS n', [id],
    );
    const pos = comp.criteria.length ? Math.max(...comp.criteria.map((c) => c.position)) + 1 : 0;
    await db.query(
      `INSERT INTO criteria (competition_id, code, name, description, max_score, weight, position)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [id, `C${rows[0].n}`, body.name, body.description, body.maxScore, body.weight, pos],
    );
    // Any previously submitted sheets or per-contestant locks no longer cover every criterion: return them to their judges.
    const returned = await db.query(
      'UPDATE judges SET submitted_at = NULL WHERE competition_id = $1 AND submitted_at IS NOT NULL RETURNING judge_number', [id],
    );
    await db.query(
      'DELETE FROM judge_contestant_submissions WHERE judge_id IN (SELECT id FROM judges WHERE competition_id = $1)', [id],
    );
    await bumpVersion(db, id);
    await audit(db, {
      competitionId: id, actor: actorOf(req), action: 'criterion.created',
      details: { code: `C${rows[0].n}`, ...body, returnedSheets: returned.rows.map((r) => r.judge_number) },
    });
  });
  await respondFull(res, { query }, S.idParam(req.params.id), 201);
});

router.patch('/:id/criteria/:criterionId', async (req, res) => {
  const body = S.criterionUpdate.parse(req.body);
  const cid = S.idParam(req.params.criterionId, 'criterion id');
  await mutate(req, async (db, comp, id) => {
    assertConfigEditable(comp);
    const crit = comp.criteria.find((c) => c.id === cid);
    if (!crit) throw notFound('Criterion not found');
    if (body.maxScore !== undefined) {
      const over = await db.query('SELECT count(*)::int AS n FROM scores WHERE criterion_id = $1 AND value > $2', [cid, body.maxScore]);
      if (over.rows[0].n) throw conflict(`${over.rows[0].n} recorded score(s) exceed the new maximum. Adjust those scores first.`);
    }
    const map = { name: 'name', description: 'description', maxScore: 'max_score', weight: 'weight' };
    const sets = []; const params = [];
    for (const [k, col] of Object.entries(map)) {
      if (body[k] !== undefined) { params.push(body[k]); sets.push(`${col} = $${params.length}`); }
    }
    if (!sets.length) return;
    params.push(cid, id);
    await db.query(`UPDATE criteria SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND competition_id = $${params.length}`, params);
    await bumpVersion(db, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'criterion.updated', details: { code: crit.code, ...body } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.delete('/:id/criteria/:criterionId', async (req, res) => {
  const cid = S.idParam(req.params.criterionId, 'criterion id');
  await mutate(req, async (db, comp, id) => {
    assertConfigEditable(comp);
    const crit = comp.criteria.find((c) => c.id === cid);
    if (!crit) throw notFound('Criterion not found');
    await db.query('DELETE FROM criteria WHERE id = $1 AND competition_id = $2', [cid, id]);
    await db.query('UPDATE competitions SET tie_break_criteria = array_remove(tie_break_criteria, $1) WHERE id = $2', [cid, id]);
    await bumpVersion(db, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'criterion.deleted', details: { code: crit.code, name: crit.name } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

async function reorder(db, table, comp, ids, existing) {
  const have = new Set(existing.map((x) => x.id));
  if (ids.length !== have.size || ids.some((x) => !have.has(x)) || new Set(ids).size !== ids.length) {
    throw badRequest('Order must list every item exactly once');
  }
  for (let i = 0; i < ids.length; i++) {
    await db.query(`UPDATE ${table} SET position = $1 WHERE id = $2 AND competition_id = $3`, [i, ids[i], comp.id]);
  }
  await touch(db, comp.id);
}

router.put('/:id/criteria/order', async (req, res) => {
  const { ids } = S.orderInput.parse(req.body);
  await mutate(req, async (db, comp) => {
    assertNotFinalized(comp);
    await reorder(db, 'criteria', comp, ids, comp.criteria);
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

/* ---------------- Judges ---------------- */

router.put('/:id/judges', async (req, res) => {
  const { count } = S.judgeCountInput.parse(req.body);
  await mutate(req, async (db, comp, id) => {
    assertConfigEditable(comp);
    await db.query('DELETE FROM judges WHERE competition_id = $1 AND judge_number > $2', [id, count]);
    await db.query(
      `INSERT INTO judges (competition_id, judge_number)
       SELECT $1, n FROM generate_series(1, $2) AS n ON CONFLICT (competition_id, judge_number) DO NOTHING`, [id, count],
    );
    await db.query('UPDATE competitions SET judge_count = $1 WHERE id = $2', [count, id]);
    await bumpVersion(db, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'judges.count_set', details: { from: comp.judgeCount, to: count } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.patch('/:id/judges/:judgeId', async (req, res) => {
  const { name } = S.judgeUpdate.parse(req.body);
  const jid = S.idParam(req.params.judgeId, 'judge id');
  await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    const r = await db.query('UPDATE judges SET name = $1 WHERE id = $2 AND competition_id = $3', [name, jid, id]);
    if (!r.rowCount) throw notFound('Judge not found');
    await touch(db, id);
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

async function issueCode(db, judgeId, competitionId) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateAccessCode();
    try {
      await db.query('SAVEPOINT issue_code');
      const r = await db.query('UPDATE judges SET access_code_hash = $1 WHERE id = $2 AND competition_id = $3', [hashAccessCode(code), judgeId, competitionId]);
      await db.query('RELEASE SAVEPOINT issue_code');
      if (!r.rowCount) throw notFound('Judge not found');
      return code;
    } catch (e) {
      if (e.code !== '23505') throw e;
      await db.query('ROLLBACK TO SAVEPOINT issue_code');
    }
  }
  throw new Error('Could not generate a unique access code');
}

router.post('/:id/judges/codes', async (req, res) => {
  const regenerate = req.body?.regenerate === true;
  const codes = await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    const out = [];
    for (const j of comp.judges) {
      if (j.hasCode && !regenerate) continue;
      out.push({ judgeId: j.id, number: j.number, name: j.name, code: await issueCode(db, j.id, id) });
    }
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'judges.codes_issued', details: { judges: out.map((o) => o.number) } });
    return out;
  });
  await respondFull(res, { query }, S.idParam(req.params.id), 200, { issuedCodes: codes });
});

router.post('/:id/judges/:judgeId/code', async (req, res) => {
  const jid = S.idParam(req.params.judgeId, 'judge id');
  const issued = await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    const j = comp.judges.find((x) => x.id === jid);
    if (!j) throw notFound('Judge not found');
    const code = await issueCode(db, jid, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'judges.code_issued', details: { judge: j.number } });
    return [{ judgeId: j.id, number: j.number, name: j.name, code }];
  });
  await respondFull(res, { query }, S.idParam(req.params.id), 200, { issuedCodes: issued });
});

router.post('/:id/judges/:judgeId/return', async (req, res) => {
  S.confirmInput.parse(req.body ?? {});
  const jid = S.idParam(req.params.judgeId, 'judge id');
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'open') throw conflict('Sheets can only be returned while the competition is open for judging');
    const jRow = await db.query(
      'SELECT id, judge_number, submitted_at FROM judges WHERE id = $1 AND competition_id = $2 FOR UPDATE',
      [jid, id],
    );
    if (!jRow.rows[0]) throw notFound('Judge not found');
    const subDel = await db.query('DELETE FROM judge_contestant_submissions WHERE judge_id = $1', [jid]);
    const wasSubmitted = Boolean(jRow.rows[0].submitted_at);
    if (!wasSubmitted && !subDel.rowCount) {
      throw conflict('This judge has not submitted any scores yet');
    }
    if (wasSubmitted) {
      await db.query('UPDATE judges SET submitted_at = NULL WHERE id = $1', [jid]);
    }
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'sheet.returned', details: { judge: jRow.rows[0].judge_number } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

/* ---------------- Contestants ---------------- */

async function validateTeamId(db, comp, teamId) {
  if (teamId === null || teamId === undefined) return null;
  const { rows } = await db.query('SELECT id, name, scope FROM teams WHERE id = $1', [teamId]);
  if (!rows[0]) throw badRequest('Selected Team / Local Church does not exist');
  if (rows[0].scope !== comp.scope) {
    throw badRequest(`Selected entry does not belong to ${comp.scope === 'church' ? 'Local Churches' : 'Teams'}`);
  }
  return rows[0];
}

async function insertContestants(db, comp, entries) {
  let pos = comp.contestants.length ? Math.max(...comp.contestants.map((c) => c.position)) + 1 : 0;
  for (const e of entries) {
    const team = await validateTeamId(db, comp, e.teamId ?? null);
    const aff = e.affiliation || (team ? team.name : '');
    await db.query(
      'INSERT INTO contestants (competition_id, name, affiliation, team_id, position) VALUES ($1, $2, $3, $4, $5)',
      [comp.id, e.name, aff, team ? team.id : null, pos++],
    );
  }
  // If judges had already submitted their full sheet, reopen them so they can score newly added contestant(s).
  if (comp.status === 'open') {
    await db.query('UPDATE judges SET submitted_at = NULL WHERE competition_id = $1 AND submitted_at IS NOT NULL', [comp.id]);
  }
  await touch(db, comp.id);
}

router.post('/:id/contestants', async (req, res) => {
  const body = S.contestantInput.parse(req.body);
  await mutate(req, async (db, comp) => {
    assertNotFinalized(comp);
    await insertContestants(db, comp, [body]);
    await audit(db, { competitionId: comp.id, actor: actorOf(req), action: 'contestant.created', details: body });
  });
  await respondFull(res, { query }, S.idParam(req.params.id), 201);
});

router.post('/:id/contestants/bulk', async (req, res) => {
  const { entries } = S.contestantBulk.parse(req.body);
  await mutate(req, async (db, comp) => {
    assertNotFinalized(comp);
    await insertContestants(db, comp, entries);
    await audit(db, { competitionId: comp.id, actor: actorOf(req), action: 'contestant.bulk_created', details: { count: entries.length } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id), 201);
});

router.put('/:id/contestants/order', async (req, res) => {
  const { ids } = S.orderInput.parse(req.body);
  await mutate(req, async (db, comp) => {
    assertNotFinalized(comp);
    await reorder(db, 'contestants', comp, ids, comp.contestants);
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.patch('/:id/contestants/:contestantId', async (req, res) => {
  const body = S.contestantUpdate.parse(req.body);
  const cid = S.idParam(req.params.contestantId, 'contestant id');
  await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    if (body.teamId !== undefined) await validateTeamId(db, comp, body.teamId);
    const sets = []; const params = [];
    for (const [k, col] of [['name', 'name'], ['affiliation', 'affiliation'], ['teamId', 'team_id']]) {
      if (body[k] !== undefined) { params.push(body[k]); sets.push(`${col} = $${params.length}`); }
    }
    if (!sets.length) return;
    params.push(cid, id);
    const r = await db.query(`UPDATE contestants SET ${sets.join(', ')} WHERE id = $${params.length - 1} AND competition_id = $${params.length}`, params);
    if (!r.rowCount) throw notFound('Contestant not found');
    await touch(db, id);
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.delete('/:id/contestants/:contestantId', async (req, res) => {
  const cid = S.idParam(req.params.contestantId, 'contestant id');
  await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    const r = await db.query('DELETE FROM contestants WHERE id = $1 AND competition_id = $2 RETURNING name', [cid, id]);
    if (!r.rowCount) throw notFound('Contestant not found');
    const remaining = comp.contestants.length - 1;
    // If deleting this contestant means a judge has now submitted all remaining contestants, auto-complete their sheet.
    if (comp.status === 'open' && remaining > 0) {
      await db.query(
        `UPDATE judges j
            SET submitted_at = now()
          WHERE j.competition_id = $1
            AND j.submitted_at IS NULL
            AND (
              SELECT count(*)::int
                FROM judge_contestant_submissions jcs
                JOIN contestants c ON c.id = jcs.contestant_id AND c.competition_id = $1
               WHERE jcs.judge_id = j.id
            ) >= $2`,
        [id, remaining],
      );
    }
    await touch(db, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'contestant.deleted', details: { name: r.rows[0].name } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

/* ---------------- Formula ---------------- */

function publicValidation(v) {
  return { valid: v.valid, errors: v.errors, normalized: v.normalized, references: v.references };
}

router.post('/:id/formula/validate', async (req, res) => {
  const { formula } = S.formulaInput.parse(req.body);
  const comp = await loadCompetition({ query }, S.idParam(req.params.id));
  res.json(publicValidation(validateFormula(formula, catalogFor(comp))));
});

router.put('/:id/formula', async (req, res) => {
  const { formula, mode } = S.formulaInput.parse(req.body);
  await mutate(req, async (db, comp, id) => {
    assertConfigEditable(comp);
    const v = validateFormula(formula, catalogFor(comp));
    if (!v.valid) throw badRequest('The formula is not valid', v.errors);
    await db.query(
      'UPDATE competitions SET formula = $1, formula_mode = COALESCE($2, formula_mode) WHERE id = $3', [v.normalized, mode ?? null, id],
    );
    await bumpVersion(db, id);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'formula.saved', details: { formula: v.normalized, mode } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

/* ---------------- Lifecycle ---------------- */

router.get('/:id/validation', async (req, res) => {
  const comp = await loadCompetition({ query }, S.idParam(req.params.id));
  res.json(checkConfiguration(comp));
});

router.post('/:id/open', async (req, res) => {
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'draft') throw conflict('Only draft competitions can be opened for judging');
    const check = checkConfiguration(comp);
    if (!check.ready) throw conflict('The configuration is not ready for judging', check.errors);
    await db.query("UPDATE competitions SET status = 'open', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'competition.opened' });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.post('/:id/close', async (req, res) => {
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'open') throw conflict('The competition is not open for judging');
    await db.query("UPDATE competitions SET status = 'draft', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'competition.closed' });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.post('/:id/unlock', async (req, res) => {
  S.confirmInput.parse(req.body ?? {});
  await mutate(req, async (db, comp, id) => {
    assertNotFinalized(comp);
    if (!comp.configLocked) throw conflict('The configuration is not locked');
    await db.query('UPDATE competitions SET config_locked = false, updated_at = now() WHERE id = $1', [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'config.unlocked', details: { submittedSheets: comp.judges.filter((j) => j.submitted).length } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.get('/:id/tally', async (req, res) => {
  const comp = await loadCompetition({ query }, S.idParam(req.params.id));
  res.json({ provisional: !FINAL.has(comp.status), ...(await computeTally({ query }, comp)) });
});

router.get('/:id/scores', async (req, res) => {
  const comp = await loadCompetition({ query }, S.idParam(req.params.id));
  const { rows } = await query(
    `SELECT j.judge_number, s.contestant_id, cr.code, s.value
       FROM scores s JOIN judges j ON j.id = s.judge_id JOIN criteria cr ON cr.id = s.criterion_id
      WHERE j.competition_id = $1 AND cr.competition_id = $1`, [comp.id],
  );
  res.json({
    judges: comp.judges,
    criteria: comp.criteria,
    contestants: comp.contestants,
    scores: rows.map((r) => ({ judgeNumber: r.judge_number, contestantId: r.contestant_id, code: r.code, value: r.value })),
  });
});

router.post('/:id/finalize', async (req, res) => {
  S.confirmInput.parse(req.body ?? {});
  await mutate(req, async (db, comp, id) => {
    if (!['open', 'draft'].includes(comp.status)) throw conflict('Results are already finalized');
    if (!comp.contestants.length) throw conflict('Add at least one contestant before finalizing results');
    if (comp.tieBreakMode === 'criteria' && !comp.tieBreakCriteria.length) {
      throw conflict('Select at least one tie-break criterion or switch tie-breaking to shared rank before finalizing');
    }
    const tally = await computeTally(db, comp);
    if (!tally.formulaValid) throw conflict('The formula is not valid', tally.formulaErrors);
    if (tally.judgeCount < 1) throw conflict('Configure at least one judge before finalizing results');
    if (tally.submittedCount < tally.judgeCount) {
      throw conflict(`All ${tally.judgeCount} configured judges must submit their score sheets before finalizing (${tally.submittedCount} of ${tally.judgeCount} submitted).`);
    }
    const failing = tally.rows.filter((r) => r.error);
    if (failing.length) {
      throw conflict(
        'Some results cannot be computed. Wait for the remaining judges or adjust the formula (e.g. use avg()).',
        failing.map((r) => `${r.name}: ${r.error}`),
      );
    }
    await db.query('UPDATE result_snapshots SET active = false WHERE competition_id = $1 AND active', [id]);
    const data = {
      competition: { id: comp.id, name: comp.name, description: comp.description, category: comp.category, entryType: comp.entryType },
      ...tally,
    };
    await db.query(
      'INSERT INTO result_snapshots (competition_id, config_version, data, finalized_by) VALUES ($1, $2, $3, $4)',
      [id, comp.configVersion, JSON.stringify(data), actorOf(req)],
    );
    await db.query("UPDATE competitions SET status = 'finalized', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'results.finalized', details: { configVersion: comp.configVersion, submittedSheets: tally.submittedCount } });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.post('/:id/reopen', async (req, res) => {
  S.confirmInput.parse(req.body ?? {});
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'finalized') throw conflict(comp.status === 'published' ? 'Unpublish the results before reopening' : 'Results are not finalized');
    await db.query('UPDATE result_snapshots SET active = false WHERE competition_id = $1 AND active', [id]);
    await db.query("UPDATE competitions SET status = 'open', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'results.reopened' });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.post('/:id/publish', async (req, res) => {
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'finalized') throw conflict('Finalize the results before publishing');
    await db.query("UPDATE competitions SET status = 'published', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'results.published' });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.post('/:id/unpublish', async (req, res) => {
  await mutate(req, async (db, comp, id) => {
    if (comp.status !== 'published') throw conflict('Results are not published');
    await db.query("UPDATE competitions SET status = 'finalized', updated_at = now() WHERE id = $1", [id]);
    await audit(db, { competitionId: id, actor: actorOf(req), action: 'results.unpublished' });
  });
  await respondFull(res, { query }, S.idParam(req.params.id));
});

router.get('/:id/results', async (req, res) => {
  const id = S.idParam(req.params.id);
  const { rows } = await query(
    'SELECT data, finalized_at, finalized_by, config_version FROM result_snapshots WHERE competition_id = $1 AND active', [id],
  );
  if (!rows[0]) throw notFound('No finalized results for this competition');
  res.json({ ...rows[0].data, finalizedAt: rows[0].finalized_at, finalizedBy: rows[0].finalized_by });
});

router.get('/:id/audit', async (req, res) => {
  const id = S.idParam(req.params.id);
  const { rows } = await query(
    'SELECT id, actor, action, details, created_at FROM audit_log WHERE competition_id = $1 ORDER BY created_at DESC, id DESC LIMIT 200', [id],
  );
  res.json(rows.map((r) => ({ id: r.id, actor: r.actor, action: r.action, details: r.details, createdAt: r.created_at })));
});

export default router;
