import { validateFormula } from '@tally/shared';
import { catalogFor } from './competitions.js';

/**
 * Configuration readiness check (spec §12). Only errors block opening for judging;
 * warnings are informational and never impose unsupported scoring restrictions.
 */
export function checkConfiguration(comp) {
  const errors = [];
  const warnings = [];
  if (!comp.name?.trim()) errors.push('Competition name is required.');
  if (!comp.criteria.length) errors.push('Add at least one judging criterion.');
  for (const c of comp.criteria) {
    if (!(c.maxScore > 0)) errors.push(`Criterion "${c.name}" needs a maximum score greater than 0.`);
  }
  if (!(comp.judgeCount >= 1)) errors.push('Set the number of judges (at least 1).');
  if (comp.judges.length !== comp.judgeCount) errors.push('Judge slots do not match the judge count. Save the judge count again.');
  if (!comp.contestants.length) errors.push(`Add at least one ${comp.entryType === 'group' ? 'group' : 'contestant'}.`);

  let formula = null;
  if (!comp.formula?.trim()) {
    errors.push('Configure the scoring formula.');
  } else {
    formula = validateFormula(comp.formula, catalogFor(comp));
    for (const e of formula.errors) errors.push(`Formula: ${e.message}`);
  }

  if (comp.tieBreakMode === 'criteria') {
    if (!comp.tieBreakCriteria.length) errors.push('Choose at least one tie-break criterion or use shared ranks.');
    const ids = new Set(comp.criteria.map((c) => c.id));
    if (comp.tieBreakCriteria.some((id) => !ids.has(id))) errors.push('A tie-break criterion no longer exists.');
  }

  const weighted = comp.criteria.filter((c) => c.weight !== null && c.weight !== undefined);
  if (weighted.length) {
    const total = weighted.reduce((a, c) => a + Number(c.weight), 0);
    if (Math.abs(total - 100) > 1e-9) warnings.push(`Criterion allocations total ${+total.toFixed(4)}%, not 100%.`);
    if (weighted.length !== comp.criteria.length) warnings.push('Some criteria have no percentage allocation.');
  }
  const missingCodes = comp.judges.filter((j) => !j.hasCode).length;
  if (missingCodes) warnings.push(`${missingCodes} judge(s) do not have an access code yet.`);
  if (formula?.valid && formula.references.variables.length === 0) {
    warnings.push('The formula does not reference any judge or criterion scores.');
  }

  return { ready: errors.length === 0, errors, warnings };
}
