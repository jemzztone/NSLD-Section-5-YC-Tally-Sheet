import { describe, it, expect } from 'vitest';
import {
  parse, tokenize, validateFormula, evaluate, buildVariableCatalog, computeVariables,
  tokensToText, textToTokens, format, roundTo, EvaluationError, FormulaError,
} from '../formula/index.js';

const config = {
  judgeCount: 3,
  criteria: [
    { code: 'C1', name: 'Content', maxScore: 40, weight: 40 },
    { code: 'C2', name: 'Delivery', maxScore: 35, weight: 35 },
    { code: 'C3', name: 'Impact', maxScore: 25, weight: null },
  ],
};
const catalog = buildVariableCatalog(config);
const run = (src, values) => {
  const v = validateFormula(src, catalog);
  expect(v.errors).toEqual([]);
  return evaluate(v.ast, values);
};

describe('tokenizer', () => {
  it('tokenizes numbers, identifiers, operators', () => {
    expect(tokenize('(J1 + 2.5) * .5').map((t) => t.value)).toEqual(['(', 'J1', '+', '2.5', ')', '*', '.5']);
  });
  it.each(['J1 ; J2', 'J1 = 2', 'alert("x")', 'J1 % 2', 'J1 ^ 2', 'a[0]', '{}', 'x.y', '`x`', "'s'", 'J1 > 2'])(
    'rejects disallowed input %s', (src) => {
      expect(() => parse(src)).toThrow(FormulaError);
    },
  );
  it('rejects malformed numbers', () => {
    expect(() => tokenize('1.2.3')).toThrow(FormulaError);
    expect(() => tokenize('2J1')).toThrow(FormulaError);
  });
  it('rejects overly long formulas', () => {
    expect(() => tokenize('1+'.repeat(1500) + '1')).toThrow(/too long/);
  });
});

describe('parser', () => {
  it('respects precedence and associativity', () => {
    expect(run('2 + 3 * 4', {})).toBe(14);
    expect(run('(2 + 3) * 4', {})).toBe(20);
    expect(run('10 - 4 - 3', {})).toBe(3);
    expect(run('24 / 4 / 2', {})).toBe(3);
    expect(run('-2 * -3', {})).toBe(6);
    expect(run('-(2 + 3)', {})).toBe(-5);
  });
  it.each([
    ['', /empty/],
    ['J1 +', /ends unexpectedly/],
    ['(J1 + J2', /Expected "\)"/],
    ['J1 + J2)', /Unmatched/],
    ['J1 J2', /operator may be missing/],
    ['sum()', /at least one/],
    ['round(J1)', /takes 2/],
    ['foo(J1)', /Unknown function/],
    ['J1 * * 2', /value is missing/],
    [', J1', /commas/],
  ])('reports syntax error for %j', (src, msg) => {
    const v = validateFormula(src, catalog);
    expect(v.valid).toBe(false);
    expect(v.errors[0].message).toMatch(msg);
  });
  it('rejects excessive nesting', () => {
    expect(() => parse('('.repeat(60) + '1' + ')'.repeat(60))).toThrow(/nested too deeply/);
  });
  it('rejects prototype-like identifiers as undefined variables', () => {
    for (const name of ['constructor', '__proto__', 'toString', 'process', 'globalThis']) {
      const v = validateFormula(`${name} + 1`, catalog);
      expect(v.valid).toBe(false);
      expect(v.errors[0].message).toMatch(/not a defined variable/);
    }
    expect(() => parse('constructor(1)')).toThrow(/Unknown function/);
  });
});

describe('validation', () => {
  it('detects undefined variables with positions', () => {
    const v = validateFormula('J1 + J4 + C9_AVG', catalog);
    expect(v.valid).toBe(false);
    expect(v.errors.map((e) => e.message)).toEqual([
      '"J4" is not a defined variable for this competition',
      '"C9_AVG" is not a defined variable for this competition',
    ]);
    expect(v.errors[0].start).toBe(5);
  });
  it('is case-insensitive and reports references', () => {
    const v = validateFormula('avg(j1, J2_c1) * c1_weight', catalog);
    expect(v.valid).toBe(true);
    expect(v.references.judges).toEqual([1, 2]);
    expect(v.references.criteria).toEqual(['C1']);
    expect(v.references.functions).toEqual(['avg']);
    expect(v.normalized).toBe('avg(J1, J2_C1) * C1_WEIGHT');
  });
  it('does not expose weight variable when no weight configured', () => {
    expect(validateFormula('C3_WEIGHT', catalog).valid).toBe(false);
  });
});

describe('computeVariables and evaluate', () => {
  const sheets = [
    { judgeNumber: 1, scores: { C1: 30, C2: 30, C3: 20 } },
    { judgeNumber: 2, scores: { C1: 36, C2: 28, C3: 22 } },
    { judgeNumber: 3, scores: { C1: 33, C2: 29, C3: 21 } },
  ];
  const values = computeVariables(config, sheets);
  it('computes totals and aggregates', () => {
    expect(values.J1).toBe(80);
    expect(values.J2).toBe(86);
    expect(values.C1_SUM).toBe(99);
    expect(values.C1_AVG).toBe(33);
    expect(values.C1_MAX).toBe(40);
    expect(values.C1_WEIGHT).toBe(40);
    expect(values.JUDGES).toBe(3);
  });
  it('evaluates spec example formulas', () => {
    expect(run('(J1 + J2 + J3) / 3', values)).toBeCloseTo(83);
    expect(run('(C1_AVG * 0.40) + (C2_AVG * 0.35) + (C3_AVG * 0.25)', values)).toBeCloseTo(13.2 + 10.15 + 5.25);
  });
  it('equivalent formulas give equal results', () => {
    const a = run('(J1 + J2 + J3) / 3', values);
    const b = run('avg(J1, J2, J3)', values);
    const c = run('sum(C1_AVG, C2_AVG, C3_AVG)', values);
    expect(a).toBeCloseTo(b, 10);
    expect(a).toBeCloseTo(c, 10);
  });
  it('handles missing judges per documented rules', () => {
    const partial = computeVariables(config, sheets.slice(0, 2));
    expect(partial.J3).toBeNull();
    expect(partial.JUDGES).toBe(2);
    expect(partial.C1_AVG).toBe(33);
    expect(run('avg(J1, J2, J3)', partial)).toBe(83);
    expect(() => run('(J1 + J2 + J3) / 3', partial)).toThrow(EvaluationError);
    try { run('J3 + 1', partial); } catch (e) { expect(e.code).toBe('MISSING'); expect(e.message).toMatch(/J3/); }
    const none = computeVariables(config, []);
    expect(run('avg(J1, J2, J3)', none)).toBeNull();
  });
  it('reports division by zero', () => {
    expect(() => run('J1 / (J1 - J1)', values)).toThrow(/Division by zero/);
  });
  it('functions behave', () => {
    expect(run('min(J1, J2, J3)', values)).toBe(80);
    expect(run('max(J1, J2, J3)', values)).toBe(86);
    expect(run('round(10 / 3, 2)', values)).toBe(3.33);
    expect(run('abs(J1 - J2)', values)).toBe(6);
    expect(() => run('round(1, 0.5)', values)).toThrow(/whole number/);
  });
  it('rejects variables missing from the value map at evaluation', () => {
    expect(() => evaluate(parse('ZZ'), {})).toThrow(/not defined/);
  });
});

describe('builder round-trip', () => {
  it.each([
    '(J1 + J2 + J3) / 3',
    'avg(J1, J2, J3) * 0.5 + -C1_AVG',
    '(C1_AVG * 0.4) + (C2_AVG * 0.35)',
  ])('text → tokens → text preserves meaning: %s', (src) => {
    const { tokens } = textToTokens(src);
    const back = tokensToText(tokens);
    expect(format(parse(back))).toBe(format(parse(src)));
    expect(back).toBe(src);
  });
  it('reports tokenization errors for builder', () => {
    expect(textToTokens('J1 $ 2').error).toMatch(/not allowed/);
  });
});

describe('roundTo', () => {
  it('rounds half up reliably', () => {
    expect(roundTo(1.005, 2)).toBe(1.01);
    expect(roundTo(83.3349, 2)).toBe(83.33);
    expect(roundTo(-2.5, 0)).toBe(-3);
    expect(roundTo(0, 2)).toBe(0);
  });
});
