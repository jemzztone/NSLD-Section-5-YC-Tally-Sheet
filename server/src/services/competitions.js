import { buildVariableCatalog } from '@tally/shared';
import { notFound } from '../middleware/errors.js';

/** Map DB rows to API shape. */
export function mapCompetition(r) {
  return {
    id: r.id,
    name: r.name,
    description: r.description,
    category: r.category,
    entryType: r.entry_type,
    scope: r.scope ?? 'team',
    rankPoints: r.rank_points ?? {},
    judgeCount: r.judge_count,
    formula: r.formula,
    formulaMode: r.formula_mode,
    rankingOrder: r.ranking_order,
    tieBreakMode: r.tie_break_mode,
    tieBreakCriteria: r.tie_break_criteria ?? [],
    decimalPlaces: r.decimal_places,
    status: r.status,
    configLocked: r.config_locked,
    configVersion: r.config_version,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

export const mapCriterion = (r) => ({
  id: r.id, code: r.code, name: r.name, description: r.description,
  maxScore: r.max_score, weight: r.weight, position: r.position,
});

export const mapContestant = (r) => ({
  id: r.id, name: r.name, affiliation: r.affiliation, position: r.position,
  teamId: r.team_id ?? null, teamName: r.team_name ?? null,
});

export const mapJudge = (r) => ({
  id: r.id, number: r.judge_number, name: r.name,
  hasCode: Boolean(r.access_code_hash), submitted: Boolean(r.submitted_at), submittedAt: r.submitted_at,
});

/**
 * Load a competition with its configuration. `db` is a pool or a transaction client.
 * @param {{forUpdate?: boolean}} opts lock the competition row (use inside transactions)
 */
export async function loadCompetition(db, id, { forUpdate = false } = {}) {
  const c = await db.query(`SELECT * FROM competitions WHERE id = $1 ${forUpdate ? 'FOR UPDATE' : ''}`, [id]);
  if (!c.rows[0]) throw notFound('Competition not found');
  // Sequential: `db` may be a single transaction client, which cannot run queries concurrently.
  const criteria = await db.query('SELECT * FROM criteria WHERE competition_id = $1 ORDER BY position, id', [id]);
  const judges = await db.query('SELECT * FROM judges WHERE competition_id = $1 ORDER BY judge_number', [id]);
  const contestants = await db.query(
    `SELECT ct.*, t.name AS team_name
       FROM contestants ct
       LEFT JOIN teams t ON t.id = ct.team_id
      WHERE ct.competition_id = $1
      ORDER BY ct.position, ct.id`, [id],
  );
  return {
    ...mapCompetition(c.rows[0]),
    criteria: criteria.rows.map(mapCriterion),
    judges: judges.rows.map(mapJudge),
    contestants: contestants.rows.map(mapContestant),
  };
}

export function catalogFor(comp) {
  return buildVariableCatalog({ judgeCount: comp.judgeCount, criteria: comp.criteria });
}
