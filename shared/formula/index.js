/**
 * NSLD Tally – shared formula engine.
 *
 * One engine for both the visual builder and manual input, used by the browser (preview)
 * and the server (validation + authoritative tallying).
 *
 * Security: this is a whitelisted recursive-descent parser and AST interpreter.
 * It never uses eval/Function, has no access to globals, objects, properties, strings,
 * or assignment, and only accepts numbers, known variables, + - * / ( ) , and a fixed
 * set of pure math functions. See docs/03-formula-language.md.
 */

export const LIMITS = Object.freeze({ maxLength: 2000, maxTokens: 800, maxDepth: 40, maxArgs: 100 });

/** System default General Average formula identifier (automatically adapts to N judges). */
export const DEFAULT_GENERAL_AVERAGE_FORMULA = 'GENERAL_AVERAGE';

/** System default General Tally points by rank per scope. */
export const DEFAULT_TEAM_RANK_POINTS = Object.freeze({ 1: 10, 2: 8, 3: 4, 4: 2 });
export const DEFAULT_CHURCH_RANK_POINTS = Object.freeze({ 1: 10, 2: 8, 3: 4 });
export const DEFAULT_CHURCH_PARTICIPATION_POINTS = 1;
export const DEFAULT_RANK_POINTS = DEFAULT_TEAM_RANK_POINTS;

/** Return configured rankPoints when non-empty, otherwise fall back to scope defaults. */
export function effectiveRankPoints(rankPoints, scope = 'team') {
  if (rankPoints && typeof rankPoints === 'object' && Object.keys(rankPoints).length > 0) {
    return rankPoints;
  }
  return scope === 'church' ? DEFAULT_CHURCH_RANK_POINTS : DEFAULT_TEAM_RANK_POINTS;
}

/**
 * Compute General Tally points earned by a ranked participant for a given scope.
 * - Team: 1st=10, 2nd=8, 3rd=4, 4th=2 (or configured rankPoints).
 * - Local Church: 1st=10, 2nd=8, 3rd=4, with participation (4th+)=1, no participant=0.
 */
export function pointsForRank(rank, rankPoints, scope = 'team') {
  if (rank === null || rank === undefined) return 0;
  const rp = effectiveRankPoints(rankPoints, scope);
  const raw = rp[String(rank)];
  if (raw !== undefined && raw !== null && Number.isFinite(Number(raw))) {
    return Number(raw);
  }
  if (scope === 'church') {
    return DEFAULT_CHURCH_PARTICIPATION_POINTS;
  }
  return 0;
}

/** Build human-readable arithmetic mean formula string for N configured judges: (J1 + ... + JN) / N */
export function formatGeneralAverageExpression(judgeCount) {
  const n = Number.isInteger(judgeCount) && judgeCount > 0 ? judgeCount : 0;
  if (n === 0) return 'GENERAL_AVERAGE';
  const terms = Array.from({ length: n }, (_, i) => `J${i + 1}`).join(' + ');
  return `(${terms}) / ${n}`;
}

export class FormulaError extends Error {
  constructor(message, start = null, end = null) {
    super(message);
    this.name = 'FormulaError';
    this.start = start;
    this.end = end;
  }
}

export class EvaluationError extends Error {
  constructor(message, code) {
    super(message);
    this.name = 'EvaluationError';
    this.code = code; // 'MISSING' | 'DIV_ZERO' | 'INVALID'
  }
}

/** Missing (unsubmitted) value marker. */
export const MISSING = null;

const isMissing = (v) => v === null || v === undefined;

function present(args) {
  return args.filter((v) => !isMissing(v));
}

export function roundTo(x, d) {
  const f = 10 ** d;
  const r = Math.round(Math.abs(x) * f + 1e-7) / f;
  const v = Number(r.toFixed(d)) * Math.sign(x);
  return Object.is(v, -0) ? 0 : v;
}

export const FUNCTIONS = Object.freeze({
  sum: {
    minArgs: 1, maxArgs: LIMITS.maxArgs, skipsMissing: true,
    description: 'Sum of the arguments',
    fn: (args) => { const p = present(args); return p.length ? p.reduce((a, b) => a + b, 0) : MISSING; },
  },
  avg: {
    minArgs: 1, maxArgs: LIMITS.maxArgs, skipsMissing: true,
    description: 'Average of the arguments',
    fn: (args) => { const p = present(args); return p.length ? p.reduce((a, b) => a + b, 0) / p.length : MISSING; },
  },
  min: {
    minArgs: 1, maxArgs: LIMITS.maxArgs, skipsMissing: true,
    description: 'Smallest argument',
    fn: (args) => { const p = present(args); return p.length ? Math.min(...p) : MISSING; },
  },
  max: {
    minArgs: 1, maxArgs: LIMITS.maxArgs, skipsMissing: true,
    description: 'Largest argument',
    fn: (args) => { const p = present(args); return p.length ? Math.max(...p) : MISSING; },
  },
  round: {
    minArgs: 2, maxArgs: 2, skipsMissing: false,
    description: 'round(x, d): round x to d decimal places (0–6)',
    fn: ([x, d]) => {
      if (!Number.isInteger(d) || d < 0 || d > 6) {
        throw new EvaluationError('round(x, d) requires d to be a whole number from 0 to 6', 'INVALID');
      }
      return roundTo(x, d);
    },
  },
  abs: {
    minArgs: 1, maxArgs: 1, skipsMissing: false,
    description: 'Absolute value',
    fn: ([x]) => Math.abs(x),
  },
});

/* ------------------------------------------------------------------ */
/* Tokenizer                                                           */
/* ------------------------------------------------------------------ */

const OPS = new Set(['+', '-', '*', '/']);

/**
 * @returns {Array<{type:'number'|'ident'|'op'|'lparen'|'rparen'|'comma', value:string, start:number, end:number}>}
 */
export function tokenize(src) {
  if (typeof src !== 'string') throw new FormulaError('Formula must be text');
  if (src.length > LIMITS.maxLength) {
    throw new FormulaError(`Formula is too long (maximum ${LIMITS.maxLength} characters)`);
  }
  const tokens = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    const start = i;
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < src.length && /[0-9]/.test(src[j])) j++;
      if (src[j] === '.') {
        j++;
        while (j < src.length && /[0-9]/.test(src[j])) j++;
      }
      const text = src.slice(i, j);
      if (text === '.' || !/^(\d+\.?\d*|\.\d+)$/.test(text)) {
        throw new FormulaError(`Invalid number "${text}"`, start, j);
      }
      if (/[A-Za-z_.]/.test(src[j] ?? '')) {
        throw new FormulaError(`Invalid number "${src.slice(i, j + 1)}"`, start, j + 1);
      }
      tokens.push({ type: 'number', value: text, start, end: j });
      i = j;
    } else if (/[A-Za-z_]/.test(ch)) {
      let j = i;
      while (j < src.length && /[A-Za-z0-9_]/.test(src[j])) j++;
      tokens.push({ type: 'ident', value: src.slice(i, j), start, end: j });
      i = j;
    } else if (OPS.has(ch)) {
      tokens.push({ type: 'op', value: ch, start, end: i + 1 }); i++;
    } else if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(', start, end: i + 1 }); i++;
    } else if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')', start, end: i + 1 }); i++;
    } else if (ch === ',') {
      tokens.push({ type: 'comma', value: ',', start, end: i + 1 }); i++;
    } else {
      throw new FormulaError(`Character "${ch}" is not allowed in formulas`, start, start + 1);
    }
    if (tokens.length > LIMITS.maxTokens) {
      throw new FormulaError(`Formula is too long (maximum ${LIMITS.maxTokens} elements)`);
    }
  }
  return tokens;
}

/* ------------------------------------------------------------------ */
/* Parser                                                              */
/* ------------------------------------------------------------------ */
//   expr    := term (('+'|'-') term)*
//   term    := unary (('*'|'/') unary)*
//   unary   := ('-'|'+') unary | primary
//   primary := number | ident | ident '(' args ')' | '(' expr ')'
//   args    := expr (',' expr)*

export function parse(src) {
  const tokens = tokenize(src);
  if (tokens.length === 0) throw new FormulaError('Formula is empty');
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];
  const endPos = src.length;

  const enter = (tok) => {
    depth++;
    if (depth > LIMITS.maxDepth) {
      throw new FormulaError('Formula is nested too deeply', tok?.start ?? null, tok?.end ?? null);
    }
  };

  const expect = (type, what) => {
    const t = peek();
    if (!t || t.type !== type) {
      throw new FormulaError(
        t ? `Expected ${what} but found "${t.value}"` : `Expected ${what} at end of formula`,
        t ? t.start : endPos, t ? t.end : endPos,
      );
    }
    pos++;
    return t;
  };

  function expr() {
    enter(peek());
    let node = term();
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = tokens[pos++].value;
      node = { type: 'binary', op, left: node, right: term() };
    }
    depth--;
    return node;
  }

  function term() {
    let node = unary();
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = tokens[pos++].value;
      node = { type: 'binary', op, left: node, right: unary() };
    }
    return node;
  }

  function unary() {
    const t = peek();
    if (t?.type === 'op' && (t.value === '-' || t.value === '+')) {
      pos++;
      enter(t);
      const arg = unary();
      depth--;
      return { type: 'unary', op: t.value, arg };
    }
    return primary();
  }

  function primary() {
    const t = peek();
    if (!t) throw new FormulaError('Formula ends unexpectedly – a value is missing', endPos, endPos);
    if (t.type === 'number') {
      pos++;
      return { type: 'number', value: Number(t.value), start: t.start, end: t.end };
    }
    if (t.type === 'ident') {
      pos++;
      if (peek()?.type === 'lparen') {
        const name = t.value.toLowerCase();
        if (!Object.hasOwn(FUNCTIONS, name)) {
          throw new FormulaError(`Unknown function "${t.value}"`, t.start, t.end);
        }
        pos++; // (
        const args = [];
        if (peek()?.type === 'rparen') {
          throw new FormulaError(`${name}() needs at least one value`, t.start, peek().end);
        }
        args.push(expr());
        while (peek()?.type === 'comma') { pos++; args.push(expr()); }
        const close = expect('rparen', '")"');
        const spec = FUNCTIONS[name];
        if (args.length < spec.minArgs || args.length > spec.maxArgs) {
          const n = spec.minArgs === spec.maxArgs ? `${spec.minArgs}` : `${spec.minArgs} or more`;
          throw new FormulaError(`${name}() takes ${n} value(s), got ${args.length}`, t.start, close.end);
        }
        return { type: 'call', name, args, start: t.start, end: close.end };
      }
      return { type: 'variable', name: t.value.toUpperCase(), start: t.start, end: t.end };
    }
    if (t.type === 'lparen') {
      pos++;
      const inner = expr();
      expect('rparen', '")"');
      return { type: 'group', expr: inner };
    }
    if (t.type === 'rparen') throw new FormulaError('Unexpected ")" – a value is missing', t.start, t.end);
    if (t.type === 'comma') throw new FormulaError('Unexpected "," – commas are only used inside functions', t.start, t.end);
    throw new FormulaError(`Unexpected "${t.value}" – a value is missing`, t.start, t.end);
  }

  const ast = expr();
  if (pos < tokens.length) {
    const t = tokens[pos];
    const msg = t.type === 'rparen' ? 'Unmatched ")"' : `Unexpected "${t.value}" – an operator may be missing`;
    throw new FormulaError(msg, t.start, t.end);
  }
  return ast;
}

/* ------------------------------------------------------------------ */
/* Variable catalog                                                    */
/* ------------------------------------------------------------------ */

/**
 * Build the list of variables available for a competition's configuration.
 * @param {{judgeCount:number, criteria:Array<{code:string,name:string,maxScore:number,weight?:number|null}>}} config
 */
export function buildVariableCatalog({ judgeCount, criteria }) {
  const vars = [];
  const n = Number.isInteger(judgeCount) && judgeCount > 0 ? judgeCount : 0;
  for (let j = 1; j <= n; j++) {
    vars.push({ name: `J${j}`, group: 'judge', judge: j, label: `Judge ${j} total`, description: `Sum of all criterion scores from Judge ${j}` });
  }
  for (const c of criteria ?? []) {
    const code = c.code.toUpperCase();
    for (let j = 1; j <= n; j++) {
      vars.push({ name: `J${j}_${code}`, group: 'judgeCriterion', judge: j, criterion: code, label: `Judge ${j} · ${c.name}`, description: `Judge ${j}'s score for ${c.name}` });
    }
    vars.push({ name: `${code}_AVG`, group: 'criterion', criterion: code, label: `${c.name} · average`, description: `Average of ${c.name} across submitted judges` });
    vars.push({ name: `${code}_SUM`, group: 'criterion', criterion: code, label: `${c.name} · sum`, description: `Sum of ${c.name} across submitted judges` });
    vars.push({ name: `${code}_MAX`, group: 'constant', criterion: code, label: `${c.name} · maximum score`, description: `Configured maximum score of ${c.name} (${c.maxScore})` });
    if (c.weight !== null && c.weight !== undefined && c.weight !== '') {
      vars.push({ name: `${code}_WEIGHT`, group: 'constant', criterion: code, label: `${c.name} · allocation %`, description: `Configured percentage allocation of ${c.name} (${c.weight}%)` });
    }
  }
  vars.push({
    name: DEFAULT_GENERAL_AVERAGE_FORMULA,
    group: 'constant',
    label: 'General Average (GA)',
    description: n > 0
      ? `Default arithmetic mean of all ${n} configured judges: ${formatGeneralAverageExpression(n)}`
      : 'Default arithmetic mean of all configured judges (automatically divides by N)',
  });
  vars.push({ name: 'JUDGE_COUNT', group: 'constant', label: 'Configured judges (N)', description: `Total number of judges configured by the Admin (${n})` });
  vars.push({ name: 'JUDGES', group: 'constant', label: 'Submitted judges', description: 'Number of judges whose sheets are submitted' });
  return vars;
}

/* ------------------------------------------------------------------ */
/* Validation and analysis                                             */
/* ------------------------------------------------------------------ */

function walk(node, visit) {
  visit(node);
  switch (node.type) {
    case 'unary': walk(node.arg, visit); break;
    case 'binary': walk(node.left, visit); walk(node.right, visit); break;
    case 'group': walk(node.expr, visit); break;
    case 'call': node.args.forEach((a) => walk(a, visit)); break;
    default: break;
  }
}

/**
 * Validate a formula against a variable catalog.
 * @returns {{valid:boolean, errors:Array<{message:string,start:number|null,end:number|null}>, ast:object|null,
 *   normalized:string|null, references:{variables:string[],judges:number[],criteria:string[],functions:string[],operators:string[]}}}
 */
export function validateFormula(src, catalog) {
  const empty = { variables: [], judges: [], criteria: [], functions: [], operators: [] };
  let ast;
  try {
    ast = parse(src ?? '');
  } catch (e) {
    if (e instanceof FormulaError) {
      return { valid: false, errors: [{ message: e.message, start: e.start, end: e.end }], ast: null, normalized: null, references: empty };
    }
    throw e;
  }
  const known = new Map((catalog ?? []).map((v) => [v.name, v]));
  const errors = [];
  const variables = new Set();
  const judges = new Set();
  const criteria = new Set();
  const functions = new Set();
  const operators = new Set();
  walk(ast, (node) => {
    if (node.type === 'variable') {
      const v = known.get(node.name);
      if (!v) {
        errors.push({ message: `"${src.slice(node.start, node.end)}" is not a defined variable for this competition`, start: node.start, end: node.end });
      } else {
        variables.add(node.name);
        if (v.judge) judges.add(v.judge);
        if (v.criterion) criteria.add(v.criterion);
      }
    } else if (node.type === 'call') {
      functions.add(node.name);
    } else if (node.type === 'binary') {
      operators.add(node.op);
    } else if (node.type === 'unary' && node.op === '-') {
      operators.add('negate');
    }
  });
  return {
    valid: errors.length === 0,
    errors,
    ast,
    normalized: format(ast),
    references: {
      variables: [...variables],
      judges: [...judges].sort((a, b) => a - b),
      criteria: [...criteria],
      functions: [...functions],
      operators: [...operators],
    },
  };
}

/** Canonical text form of an AST (used for preview and storage). */
export function format(node) {
  switch (node.type) {
    case 'number': return String(node.value);
    case 'variable': return node.name;
    case 'unary': return `${node.op}${format(node.arg)}`;
    case 'binary': return `${format(node.left)} ${node.op} ${format(node.right)}`;
    case 'group': return `(${format(node.expr)})`;
    case 'call': return `${node.name}(${node.args.map(format).join(', ')})`;
    default: throw new FormulaError('Invalid formula structure');
  }
}

/* ------------------------------------------------------------------ */
/* Evaluation                                                          */
/* ------------------------------------------------------------------ */

function num(v, what) {
  if (isMissing(v)) throw new EvaluationError(`${what} has no submitted score`, 'MISSING');
  return v;
}

function label(node) {
  return node.type === 'variable' ? node.name : 'A value';
}

/**
 * Evaluate a parsed formula.
 * @param {object} ast   Result of parse()/validateFormula().ast
 * @param {Record<string, number|null>} values  Variable values (null = missing)
 * @returns {number|null} null when the whole result is missing (e.g. avg of only missing values)
 * @throws {EvaluationError}
 */
export function evaluate(ast, values) {
  const get = (name) => (Object.hasOwn(values, name) ? values[name] : undefined);
  const ev = (node) => {
    switch (node.type) {
      case 'number': return node.value;
      case 'variable': {
        const v = get(node.name);
        if (v === undefined) throw new EvaluationError(`${node.name} is not defined`, 'INVALID');
        if (v !== null && (typeof v !== 'number' || !Number.isFinite(v))) {
          throw new EvaluationError(`${node.name} is not a valid number`, 'INVALID');
        }
        return v;
      }
      case 'group': return ev(node.expr);
      case 'unary': {
        const a = num(ev(node.arg), label(node.arg));
        return node.op === '-' ? -a : a;
      }
      case 'binary': {
        const a = num(ev(node.left), label(node.left));
        const b = num(ev(node.right), label(node.right));
        switch (node.op) {
          case '+': return a + b;
          case '-': return a - b;
          case '*': return a * b;
          case '/':
            if (b === 0) throw new EvaluationError('Division by zero', 'DIV_ZERO');
            return a / b;
          default: throw new EvaluationError('Invalid operator', 'INVALID');
        }
      }
      case 'call': {
        const spec = FUNCTIONS[node.name];
        if (!spec) throw new EvaluationError(`Unknown function ${node.name}`, 'INVALID');
        const args = node.args.map((a) => {
          const v = ev(a);
          return spec.skipsMissing ? v : num(v, label(a));
        });
        return spec.fn(args);
      }
      default: throw new EvaluationError('Invalid formula structure', 'INVALID');
    }
  };
  const result = ev(ast);
  if (result !== null && !Number.isFinite(result)) throw new EvaluationError('Result is not a finite number', 'INVALID');
  return result;
}

/**
 * Compute variable values for one contestant.
 * @param {{judgeCount:number, criteria:Array<{code:string,maxScore:number,weight?:number|null}>}} config
 * @param {Array<{judgeNumber:number, scores:Record<string, number|null>}>} sheets  Submitted sheets only.
 */
export function computeVariables({ judgeCount, criteria }, sheets) {
  const values = {};
  const byJudge = new Map((sheets ?? []).map((s) => [s.judgeNumber, s]));
  const codes = (criteria ?? []).map((c) => c.code.toUpperCase());
  for (let j = 1; j <= judgeCount; j++) {
    const sheet = byJudge.get(j);
    let total = 0;
    let complete = Boolean(sheet);
    for (const code of codes) {
      const raw = sheet ? sheet.scores?.[code] : null;
      const v = isMissing(raw) || raw === '' ? null : Number(raw);
      values[`J${j}_${code}`] = v;
      if (v === null) complete = false; else total += v;
    }
    values[`J${j}`] = complete && codes.length ? total : null;
  }
  for (const c of criteria ?? []) {
    const code = c.code.toUpperCase();
    const vals = [];
    for (let j = 1; j <= judgeCount; j++) {
      const v = values[`J${j}_${code}`];
      if (v !== null) vals.push(v);
    }
    values[`${code}_SUM`] = vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    values[`${code}_AVG`] = vals.length ? values[`${code}_SUM`] / vals.length : null;
    values[`${code}_MAX`] = Number(c.maxScore);
    if (c.weight !== null && c.weight !== undefined && c.weight !== '') values[`${code}_WEIGHT`] = Number(c.weight);
  }
  const validJudgeCount = Number.isInteger(judgeCount) && judgeCount > 0 ? judgeCount : 0;
  values.JUDGE_COUNT = validJudgeCount;
  values.JUDGES = (sheets ?? []).filter((s) => s.judgeNumber >= 1 && s.judgeNumber <= validJudgeCount).length;

  // General Average = (J1 + J2 + ... + JN) / N
  // Requires all N configured judges to have valid submitted scores; never treats missing scores as 0;
  // prevents division by zero when N = 0; avoids intermediate rounding.
  if (validJudgeCount > 0 && codes.length > 0) {
    let sumJudges = 0;
    let allComplete = true;
    for (let j = 1; j <= validJudgeCount; j++) {
      const jVal = values[`J${j}`];
      if (jVal === null || jVal === undefined) {
        allComplete = false;
        break;
      }
      sumJudges += jVal;
    }
    values[DEFAULT_GENERAL_AVERAGE_FORMULA] = allComplete ? sumJudges / validJudgeCount : null;
  } else {
    values[DEFAULT_GENERAL_AVERAGE_FORMULA] = null;
  }
  return values;
}

/* ------------------------------------------------------------------ */
/* Builder helpers                                                     */
/* ------------------------------------------------------------------ */

/** Convert builder tokens back to formula text. */
export function tokensToText(tokens) {
  let out = '';
  tokens.forEach((t, i) => {
    const prev = tokens[i - 1];
    if (i === 0) { out += t.value; return; }
    const noSpaceBefore = t.type === 'rparen' || t.type === 'comma' || prev.type === 'lparen'
      || (t.type === 'lparen' && prev.type === 'ident')
      || (prev.type === 'op' && (i === 1 || ['op', 'lparen', 'comma'].includes(tokens[i - 2]?.type)));
    out += (noSpaceBefore ? '' : ' ') + t.value;
  });
  return out;
}

/** Tokenize for the visual builder; returns null tokens if the text cannot be tokenized. */
export function textToTokens(src) {
  try {
    return { tokens: tokenize(src ?? ''), error: null };
  } catch (e) {
    if (e instanceof FormulaError) return { tokens: null, error: e.message };
    throw e;
  }
}
