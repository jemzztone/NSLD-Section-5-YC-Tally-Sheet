import { describe, it, expect } from 'vitest';
import { rankRows } from '../src/services/tally.js';

const row = (id, score, avgs = {}) => ({ id, position: id, score, criterionAverages: avgs });
const opts = { order: 'desc', decimals: 2, tieBreakMode: 'shared', tieBreakCodes: [] };
const ranks = (rows) => rows.map((r) => [r.id, r.rank]);

describe('rankRows', () => {
  it('ranks highest first with standard competition ranking for ties', () => {
    const out = rankRows([row(1, 80), row(2, 90), row(3, 90), row(4, 70)], opts);
    expect(ranks(out)).toEqual([[2, 1], [3, 1], [1, 3], [4, 4]]);
  });
  it('supports ascending order', () => {
    const out = rankRows([row(1, 3), row(2, 1), row(3, 2)], { ...opts, order: 'asc' });
    expect(ranks(out)).toEqual([[2, 1], [3, 2], [1, 3]]);
  });
  it('detects ties on rounded values', () => {
    const out = rankRows([row(1, 85.004), row(2, 84.996)], opts);
    expect(out.map((r) => r.rank)).toEqual([1, 1]);
  });
  it('breaks ties by priority criteria, falling back to shared rank', () => {
    const rows = [
      row(1, 90, { C1: 40, C2: 30 }),
      row(2, 90, { C1: 45, C2: 20 }),
      row(3, 90, { C1: 40, C2: 35 }),
      row(4, 95, { C1: 10, C2: 10 }),
      row(5, 90, { C1: 40, C2: 35 }),
    ];
    const out = rankRows(rows, { ...opts, tieBreakMode: 'criteria', tieBreakCodes: ['C1', 'C2'] });
    expect(ranks(out)).toEqual([[4, 1], [2, 2], [3, 3], [5, 3], [1, 5]]);
    expect(out.find((r) => r.id === 2).tieBreakApplied).toBe(true);
    expect(out.find((r) => r.id === 4).tieBreakApplied).toBe(false);
  });
  it('places non-computable rows last without a rank', () => {
    const out = rankRows([row(1, null), row(2, 10)], opts);
    expect(ranks(out)).toEqual([[2, 1], [1, null]]);
  });
});
