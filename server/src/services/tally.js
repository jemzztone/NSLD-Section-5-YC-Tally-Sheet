import { validateFormula, evaluate, computeVariables, roundTo, EvaluationError, DEFAULT_GENERAL_AVERAGE_FORMULA } from '@tally/shared';
import { catalogFor } from './competitions.js';

/**
 * Rank computed rows. Pure function – unit tested.
 * @param {Array<{id:number, score:number|null, criterionAverages:Record<string, number|null>}>} rows
 * @param {{order:'desc'|'asc', decimals:number, tieBreakMode:'shared'|'criteria', tieBreakCodes:string[]}} opts
 * @returns rows with rank and tieBreakApplied, ranked first then unranked (score null)
 */
export function rankRows(rows, { order, decimals, tieBreakMode, tieBreakCodes }) {
  const dir = order === 'asc' ? 1 : -1;
  const ranked = rows.filter((r) => r.score !== null).map((r) => ({ ...r, rounded: roundTo(r.score, decimals) }));
  const unranked = rows.filter((r) => r.score === null).map((r) => ({ ...r, rank: null, rounded: null, tieBreakApplied: false }));

  const cmpScore = (a, b) => (a.rounded - b.rounded) * dir;
  const cmpTieBreak = (a, b) => {
    if (tieBreakMode !== 'criteria') return 0;
    const missing = order === 'asc' ? Infinity : -Infinity;
    for (const code of tieBreakCodes) {
      const x = roundTo(a.criterionAverages[code] ?? missing, 6);
      const y = roundTo(b.criterionAverages[code] ?? missing, 6);
      if (x !== y) return (x - y) * dir;
    }
    return 0;
  };
  ranked.sort((a, b) => cmpScore(a, b) || cmpTieBreak(a, b) || a.position - b.position || a.id - b.id);

  for (let i = 0; i < ranked.length; i++) {
    const prev = ranked[i - 1];
    const cur = ranked[i];
    if (prev && cmpScore(prev, cur) === 0 && cmpTieBreak(prev, cur) === 0) {
      cur.rank = prev.rank;
    } else {
      cur.rank = i + 1;
    }
    const tiedOnScore = (prev && cmpScore(prev, cur) === 0) || (ranked[i + 1] && cmpScore(cur, ranked[i + 1]) === 0);
    cur.tieBreakApplied = Boolean(tiedOnScore && tieBreakMode === 'criteria');
  }
  // tieBreakApplied only meaningful when ranks actually differ within a score group
  for (const r of ranked) {
    if (r.tieBreakApplied) {
      const group = ranked.filter((o) => o.rounded === r.rounded);
      r.tieBreakApplied = new Set(group.map((o) => o.rank)).size > 1;
    }
  }
  return [...ranked, ...unranked];
}

/**
 * Compute the full tally for a competition using only submitted sheets.
 * @param db pool or transaction client
 * @param comp result of loadCompetition()
 */
export async function computeTally(db, comp) {
  const validation = validateFormula(comp.formula, catalogFor(comp));
  const submittedJudges = comp.judges.filter((j) => j.submitted);
  const base = {
    competitionId: comp.id,
    formula: comp.formula,
    formulaValid: validation.valid,
    formulaErrors: validation.errors.map((e) => e.message),
    configVersion: comp.configVersion,
    decimalPlaces: comp.decimalPlaces,
    rankingOrder: comp.rankingOrder,
    tieBreakMode: comp.tieBreakMode,
    tieBreakCriteria: comp.tieBreakCriteria
      .map((id) => comp.criteria.find((c) => c.id === id))
      .filter(Boolean)
      .map((c) => ({ id: c.id, code: c.code, name: c.name })),
    criteria: comp.criteria.map((c) => ({ id: c.id, code: c.code, name: c.name, maxScore: c.maxScore, weight: c.weight })),
    judges: comp.judges.map((j) => ({ number: j.number, name: j.name, submitted: j.submitted, submittedAt: j.submittedAt })),
    submittedCount: submittedJudges.length,
    judgeCount: comp.judgeCount,
    incomplete: comp.judgeCount < 1 || submittedJudges.length < comp.judgeCount,
    isDefaultFormula: (comp.formula || '').trim().toUpperCase() === DEFAULT_GENERAL_AVERAGE_FORMULA,
    computedAt: new Date().toISOString(),
  };
  if (!validation.valid) return { ...base, rows: [] };

  const { rows: scoreRows } = await db.query(
    `SELECT s.contestant_id, j.judge_number, cr.code, s.value
       FROM scores s
       JOIN judges j ON j.id = s.judge_id
       JOIN criteria cr ON cr.id = s.criterion_id
      WHERE j.competition_id = $1 AND cr.competition_id = $1 AND j.submitted_at IS NOT NULL`,
    [comp.id],
  );
  // contestantId -> judgeNumber -> { code: value }
  const byContestant = new Map();
  for (const r of scoreRows) {
    if (!byContestant.has(r.contestant_id)) byContestant.set(r.contestant_id, new Map());
    const m = byContestant.get(r.contestant_id);
    if (!m.has(r.judge_number)) m.set(r.judge_number, {});
    m.get(r.judge_number)[r.code] = r.value;
  }

  const cfg = { judgeCount: comp.judgeCount, criteria: comp.criteria };
  const computed = comp.contestants.map((ct) => {
    const judgeMap = byContestant.get(ct.id) ?? new Map();
    const sheets = submittedJudges.map((j) => ({ judgeNumber: j.number, scores: judgeMap.get(j.number) ?? {} }));
    const values = computeVariables(cfg, sheets);
    let score = null;
    let error = null;
    try {
      score = evaluate(validation.ast, values);
      if (score === null) {
        error = comp.judgeCount < 1
          ? 'No judges configured'
          : submittedJudges.length < comp.judgeCount
            ? `Pending (${submittedJudges.length}/${comp.judgeCount} judges submitted)`
            : 'No submitted scores yet';
      }
    } catch (e) {
      if (!(e instanceof EvaluationError)) throw e;
      error = e.code === 'MISSING' ? `${e.message} (judge has not submitted)` : e.message;
    }
    const criterionAverages = Object.fromEntries(comp.criteria.map((c) => [c.code, values[`${c.code}_AVG`]]));
    const judgeTotals = Object.fromEntries(comp.judges.map((j) => [j.number, values[`J${j.number}`]]));
    const judgeScores = Object.fromEntries(comp.judges.map((j) => [
      j.number, Object.fromEntries(comp.criteria.map((c) => [c.code, values[`J${j.number}_${c.code}`]])),
    ]));
    return {
      id: ct.id, name: ct.name, affiliation: ct.affiliation, teamId: ct.teamId ?? null, teamName: ct.teamName ?? null, position: ct.position,
      score, error, criterionAverages, judgeTotals, judgeScores,
    };
  });

  const ranked = rankRows(computed, {
    order: comp.rankingOrder,
    decimals: comp.decimalPlaces,
    tieBreakMode: comp.tieBreakMode,
    tieBreakCodes: base.tieBreakCriteria.map((c) => c.code),
  });
  return {
    ...base,
    rows: ranked.map((r) => ({
      contestantId: r.id, name: r.name, affiliation: r.affiliation, teamId: r.teamId ?? null, teamName: r.teamName ?? null,
      rank: r.rank, score: r.score, displayScore: r.rounded, error: r.error,
      tieBreakApplied: r.tieBreakApplied,
      criterionAverages: r.criterionAverages, judgeTotals: r.judgeTotals, judgeScores: r.judgeScores,
    })),
  };
}
