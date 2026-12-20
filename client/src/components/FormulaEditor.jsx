import { useMemo, useState } from 'react';
import {
  Blocks, Code2, CheckCircle2, AlertCircle, X, Delete, Trash2, Plus, Calculator, Save, Sparkles,
} from 'lucide-react';
import {
  buildVariableCatalog, validateFormula, evaluate, computeVariables,
  FUNCTIONS, tokensToText, textToTokens, roundTo, EvaluationError,
  DEFAULT_GENERAL_AVERAGE_FORMULA, formatGeneralAverageExpression,
} from '@tally/shared';
import { Alert } from './Alert.jsx';

const OPERATORS = ['+', '-', '*', '/', '(', ')', ','];

export function FormulaEditor({ competition, disabled, onSave }) {
  const [mode, setMode] = useState(competition.formulaMode || 'builder');
  const [formula, setFormula] = useState(competition.formula || '');
  const [numberDraft, setNumberDraft] = useState('');
  const [selectedJudge, setSelectedJudge] = useState('1');
  const [selectedCriterionRaw, setSelectedCriterion] = useState(competition.criteria[0]?.code || '');
  const [saving, setSaving] = useState(false);
  const [saveMsg, setSaveMsg] = useState(null);
  const [saveErr, setSaveErr] = useState(null);

  const selectedCriterion = competition.criteria.some((c) => c.code === selectedCriterionRaw)
    ? selectedCriterionRaw
    : (competition.criteria[0]?.code || '');

  const catalog = useMemo(
    () => buildVariableCatalog({ judgeCount: competition.judgeCount, criteria: competition.criteria }),
    [competition.judgeCount, competition.criteria],
  );

  const validation = useMemo(() => validateFormula(formula, catalog), [formula, catalog]);
  const tokenized = useMemo(() => textToTokens(formula), [formula]);

  // Controlled sample inputs (never saved or confused with real results)
  const [sampleOverrides, setSampleOverrides] = useState({});
  const getSampleValue = (j, c) => {
    const k = `${j}:${c.code}`;
    if (Object.hasOwn(sampleOverrides, k)) return sampleOverrides[k];
    return String(roundTo(c.maxScore * 0.8, 2));
  };

  const sampleResult = useMemo(() => {
    if (!validation.valid || !validation.ast) return { value: null, error: null };
    const sheets = [];
    for (let j = 1; j <= competition.judgeCount; j++) {
      const scores = {};
      for (const c of competition.criteria) {
        const k = `${j}:${c.code}`;
        const raw = Object.hasOwn(sampleOverrides, k) ? sampleOverrides[k] : roundTo(c.maxScore * 0.8, 2);
        scores[c.code] = raw === '' || raw === undefined || raw === null ? null : Number(raw);
      }
      sheets.push({ judgeNumber: j, scores });
    }
    const vars = computeVariables({ judgeCount: competition.judgeCount, criteria: competition.criteria }, sheets);
    try {
      const val = evaluate(validation.ast, vars);
      if (val === null) return { value: null, error: 'Sample result is empty (all referenced inputs are blank).' };
      return { value: roundTo(val, competition.decimalPlaces), raw: val, error: null };
    } catch (e) {
      if (e instanceof EvaluationError) return { value: null, error: e.message };
      return { value: null, error: 'Could not evaluate sample.' };
    }
  }, [validation, sampleOverrides, competition.judgeCount, competition.criteria, competition.decimalPlaces]);

  const appendTokens = (newTokens) => {
    if (disabled) return;
    setSaveMsg(null);
    setSaveErr(null);
    if (tokenized.tokens) {
      setFormula(tokensToText([...tokenized.tokens, ...newTokens]));
    } else {
      const sep = formula.trim() ? ' ' : '';
      setFormula(formula + sep + tokensToText(newTokens));
    }
  };

  const removeTokenAt = (idx) => {
    if (disabled || !tokenized.tokens) return;
    const next = tokenized.tokens.filter((_, i) => i !== idx);
    setFormula(tokensToText(next));
    setSaveMsg(null);
  };

  const backspace = () => {
    if (disabled || !tokenized.tokens?.length) return;
    setFormula(tokensToText(tokenized.tokens.slice(0, -1)));
    setSaveMsg(null);
  };

  const insertNumber = (e) => {
    e.preventDefault();
    const cleaned = numberDraft.trim();
    if (!/^(\d+\.?\d*|\.\d+)$/.test(cleaned)) return;
    appendTokens([{ type: 'number', value: cleaned }]);
    setNumberDraft('');
  };

  const insertFunction = (fnName) => {
    appendTokens([{ type: 'ident', value: fnName }, { type: 'lparen', value: '(' }]);
  };

  const handleSave = async () => {
    setSaveErr(null);
    setSaveMsg(null);
    if (!validation.valid) return;
    setSaving(true);
    try {
      await onSave(validation.normalized, mode);
      setSaveMsg('Scoring formula saved.');
    } catch (e) {
      setSaveErr(e.message || 'Failed to save formula.');
    } finally {
      setSaving(false);
    }
  };

  const judgeVars = catalog.filter((v) => v.group === 'judge');
  const criterionVars = catalog.filter((v) => v.group === 'criterion');
  const constantVars = catalog.filter((v) => v.group === 'constant');
  const noSetup = competition.judgeCount < 1 || competition.criteria.length === 0;

  // Dynamic 1-click helpers generated from this competition's actual configured judges & criteria
  const allJudgeNames = judgeVars.map((v) => v.name);
  const applyQuick = (expr) => {
    if (disabled) return;
    setFormula(expr);
    setSaveMsg(null);
    setSaveErr(null);
  };
  const avgAllJudgesExpr = allJudgeNames.length ? `avg(${allJudgeNames.join(', ')})` : '';
  const sumAllJudgesExpr = allJudgeNames.length ? `sum(${allJudgeNames.join(', ')})` : '';
  const gaExpanded = formatGeneralAverageExpression(competition.judgeCount);
  const isDefaultGA = formula.trim().toUpperCase() === DEFAULT_GENERAL_AVERAGE_FORMULA;
  const hasAllWeights = competition.criteria.length > 0 && competition.criteria.every((c) => c.weight !== null && c.weight !== undefined && c.weight !== '');
  const weightedExpr = hasAllWeights
    ? competition.criteria.map((c) => `(${c.code}_AVG / ${c.code}_MAX * ${c.code}_WEIGHT)`).join(' + ')
    : '';

  return (
    <div className="stack">
      {noSetup && (
        <Alert type="warning" title="Configure criteria and judges first">
          Add at least one judging criterion and set the judge count so the available formula variables can be generated.
        </Alert>
      )}

      {saveErr && <Alert type="error">{saveErr}</Alert>}
      {saveMsg && <Alert type="success">{saveMsg}</Alert>}

      <div className="card">
        <div className="row-between" style={{ marginBottom: 16 }}>
          <div>
            <h2>Scoring Formula Configuration</h2>
            <p className="subtle" style={{ margin: 0 }}>
              Both methods produce and validate the same formula using one shared calculation engine.
            </p>
          </div>
          <div className="row" role="tablist" aria-label="Formula input method">
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'builder'}
              className={`btn btn-sm ${mode === 'builder' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setMode('builder')}
            >
              <Blocks size={15} />
              Visual Builder
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'manual'}
              className={`btn btn-sm ${mode === 'manual' ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setMode('manual')}
            >
              <Code2 size={15} />
              Manual Input
            </button>
          </div>
        </div>

        {isDefaultGA && !noSetup && (
          <div style={{ marginBottom: 14, padding: '10px 12px', borderRadius: 'var(--radius-sm)', background: 'rgba(14, 165, 233, 0.12)', border: '1px solid rgba(56, 189, 248, 0.3)' }}>
            <div className="row-between" style={{ gap: 8 }}>
              <span style={{ fontSize: 13 }}>
                <strong>Default General Average Active:</strong>{' '}
                <span className="mono">GA = {gaExpanded}</span>
              </span>
              <span className="badge badge-open">Auto-adjusts to N = {competition.judgeCount}</span>
            </div>
          </div>
        )}

        {/* OPTION A: VISUAL FORMULA BUILDER */}
        {mode === 'builder' && (
          <div className="stack">
            {!noSetup && (
              <div style={{ padding: 12, borderRadius: 'var(--radius-sm)', background: 'var(--surface-muted)', border: '1px solid var(--border)' }}>
                <div className="row" style={{ gap: 6, marginBottom: 8 }}>
                  <Sparkles size={15} style={{ color: 'var(--accent)' }} />
                  <strong style={{ fontSize: 13 }}>Quick Formula</strong>
                  <span className="subtle">
                    — One click to fill (highest score wins by default; change in Overview → Ranking Order)
                  </span>
                </div>
                <div className="op-grid">
                  <button
                    type="button"
                    className={`btn btn-sm ${isDefaultGA ? 'btn-primary' : 'btn-accent'}`}
                    disabled={disabled}
                    onClick={() => applyQuick(DEFAULT_GENERAL_AVERAGE_FORMULA)}
                  >
                    Default General Average ({gaExpanded})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={disabled}
                    onClick={() => applyQuick(avgAllJudgesExpr)}
                  >
                    Average of All Judges ({allJudgeNames.length === 1 ? 'J1' : `J1–J${allJudgeNames.length}`})
                  </button>
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    disabled={disabled}
                    onClick={() => applyQuick(sumAllJudgesExpr)}
                  >
                    Total Sum of All Judges
                  </button>
                  {weightedExpr && (
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={disabled}
                      onClick={() => applyQuick(weightedExpr)}
                    >
                      Weighted Criteria (% Allocation)
                    </button>
                  )}
                </div>
              </div>
            )}

            <div>
              <div className="row-between" style={{ marginBottom: 6 }}>
                <label className="subtle" style={{ fontWeight: 600 }}>Formula expression</label>
                <div className="row">
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disabled || !tokenized.tokens?.length}
                    onClick={backspace}
                  >
                    <Delete size={14} /> Undo last
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    disabled={disabled || !formula}
                    onClick={() => { setFormula(''); setSaveMsg(null); }}
                  >
                    <Trash2 size={14} /> Clear
                  </button>
                </div>
              </div>

              {tokenized.error ? (
                <Alert type="error" title="Cannot show in Visual Builder">
                  {tokenized.error}. Switch to Manual Input to fix the invalid character, or Clear to rebuild.
                </Alert>
              ) : (
                <div className="formula-canvas" aria-label="Visual formula components">
                  {tokenized.tokens.length === 0 ? (
                    <span className="subtle">Select variables, operators, functions, or numbers below to build your formula.</span>
                  ) : (
                    tokenized.tokens.map((tok, i) => {
                      const isFn = tok.type === 'ident' && tokenized.tokens[i + 1]?.type === 'lparen';
                      const cls = tok.type === 'ident'
                        ? (isFn ? 'formula-chip-fn' : 'formula-chip-var')
                        : (tok.type === 'op' ? 'formula-chip-op' : '');
                      return (
                        <span key={`${i}-${tok.value}`} className={`formula-chip ${cls}`}>
                          {tok.value}
                          {!disabled && (
                            <button type="button" onClick={() => removeTokenAt(i)} aria-label={`Remove ${tok.value}`}>
                              <X size={13} />
                            </button>
                          )}
                        </span>
                      );
                    })
                  )}
                </div>
              )}
            </div>

            <div className="grid-2">
              {/* Operators & Functions & Number */}
              <div className="stack-sm">
                <span className="subtle" style={{ fontWeight: 600 }}>Operators &amp; grouping</span>
                <div className="op-grid">
                  {OPERATORS.map((op) => (
                    <button
                      key={op}
                      type="button"
                      className="btn btn-secondary btn-sm mono"
                      style={{ minWidth: 38 }}
                      disabled={disabled}
                      onClick={() => appendTokens([{ type: op === '(' ? 'lparen' : op === ')' ? 'rparen' : op === ',' ? 'comma' : 'op', value: op }])}
                    >
                      {op}
                    </button>
                  ))}
                </div>

                <span className="subtle" style={{ fontWeight: 600, marginTop: 6 }}>Functions</span>
                <div className="op-grid">
                  {Object.entries(FUNCTIONS).map(([name, spec]) => (
                    <button
                      key={name}
                      type="button"
                      className="var-pill mono"
                      title={spec.description}
                      disabled={disabled}
                      onClick={() => insertFunction(name)}
                    >
                      {name}(…)
                    </button>
                  ))}
                </div>

                <span className="subtle" style={{ fontWeight: 600, marginTop: 6 }}>Insert number</span>
                <form className="row" onSubmit={insertNumber}>
                  <input
                    type="text"
                    inputMode="decimal"
                    className="input"
                    style={{ maxWidth: 140 }}
                    placeholder="e.g. 0.40 or 3"
                    value={numberDraft}
                    disabled={disabled}
                    onChange={(e) => setNumberDraft(e.target.value)}
                    aria-label="Number value"
                  />
                  <button type="submit" className="btn btn-secondary btn-sm" disabled={disabled || !/^(\d+\.?\d*|\.\d+)$/.test(numberDraft.trim())}>
                    <Plus size={14} /> Add number
                  </button>
                </form>
              </div>

              {/* Variables */}
              <div className="stack-sm">
                <span className="subtle" style={{ fontWeight: 600 }}>Judges&apos; totals</span>
                <div className="op-grid">
                  {judgeVars.map((v) => (
                    <button
                      key={v.name}
                      type="button"
                      className="var-pill"
                      title={v.description}
                      disabled={disabled}
                      onClick={() => appendTokens([{ type: 'ident', value: v.name }])}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>{v.name}</span>
                    </button>
                  ))}
                  {judgeVars.length === 0 && <span className="subtle">No judges configured.</span>}
                </div>

                <span className="subtle" style={{ fontWeight: 600, marginTop: 6 }}>Criteria averages &amp; sums</span>
                <div className="op-grid">
                  {criterionVars.map((v) => (
                    <button
                      key={v.name}
                      type="button"
                      className="var-pill"
                      title={v.description}
                      disabled={disabled}
                      onClick={() => appendTokens([{ type: 'ident', value: v.name }])}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>{v.name}</span>
                      <span className="subtle">{v.label}</span>
                    </button>
                  ))}
                  {criterionVars.length === 0 && <span className="subtle">No criteria configured.</span>}
                </div>

                {competition.judgeCount > 0 && competition.criteria.length > 0 && (
                  <>
                    <span className="subtle" style={{ fontWeight: 600, marginTop: 6 }}>Specific judge &times; criterion</span>
                    <div className="row">
                      <select
                        className="select"
                        style={{ width: 'auto', minWidth: 110 }}
                        value={selectedJudge}
                        disabled={disabled}
                        onChange={(e) => setSelectedJudge(e.target.value)}
                        aria-label="Select judge"
                      >
                        {Array.from({ length: competition.judgeCount }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={String(n)}>Judge {n}</option>
                        ))}
                      </select>
                      <select
                        className="select"
                        style={{ flex: 1, minWidth: 140 }}
                        value={selectedCriterion}
                        disabled={disabled}
                        onChange={(e) => setSelectedCriterion(e.target.value)}
                        aria-label="Select criterion"
                      >
                        {competition.criteria.map((c) => (
                          <option key={c.code} value={c.code}>{c.code} – {c.name}</option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        disabled={disabled || !selectedCriterion}
                        onClick={() => appendTokens([{ type: 'ident', value: `J${selectedJudge}_${selectedCriterion}` }])}
                      >
                        <Plus size={14} /> Add <span className="mono">J{selectedJudge}_{selectedCriterion}</span>
                      </button>
                    </div>
                  </>
                )}

                <span className="subtle" style={{ fontWeight: 600, marginTop: 6 }}>Limits, weights &amp; counts</span>
                <div className="op-grid">
                  {constantVars.map((v) => (
                    <button
                      key={v.name}
                      type="button"
                      className="var-pill"
                      title={v.description}
                      disabled={disabled}
                      onClick={() => appendTokens([{ type: 'ident', value: v.name }])}
                    >
                      <span className="mono" style={{ fontWeight: 600 }}>{v.name}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* OPTION B: MANUAL FORMULA INPUT */}
        {mode === 'manual' && (
          <div className="stack">
            <div className="field">
              <label htmlFor="manual-formula-input">Mathematical Formula Expression</label>
              <textarea
                id="manual-formula-input"
                className="textarea mono"
                rows={3}
                value={formula}
                disabled={disabled}
                onChange={(e) => { setFormula(e.target.value); setSaveMsg(null); setSaveErr(null); }}
                placeholder="Enter a formula using the available variables below, e.g. avg(J1, J2, J3)"
              />
              <span className="field-hint">
                Operators: <code>+ - * / ( )</code> · Functions: <code>sum, avg, min, max, round(x, d), abs(x)</code>. Click any variable below to insert it.
              </span>
            </div>

            <div>
              <div className="subtle" style={{ fontWeight: 600, marginBottom: 6 }}>Available variables for this competition</div>
              <div className="op-grid">
                {catalog.filter((v) => v.group !== 'judgeCriterion').map((v) => (
                  <button
                    key={v.name}
                    type="button"
                    className="var-pill"
                    title={v.description}
                    disabled={disabled}
                    onClick={() => setFormula((prev) => (prev.trim() ? `${prev} ${v.name}` : v.name))}
                  >
                    <span className="mono" style={{ fontWeight: 600 }}>{v.name}</span>
                    <span className="subtle">{v.label}</span>
                  </button>
                ))}
              </div>
              {competition.judgeCount > 0 && competition.criteria.length > 0 && (
                <p className="field-hint" style={{ marginTop: 8 }}>
                  Per-judge, per-criterion scores are also available as <code>J1_C1</code> … <code>J{competition.judgeCount}_{competition.criteria[competition.criteria.length - 1]?.code}</code>.
                </p>
              )}
            </div>
          </div>
        )}

        {/* VALIDATION & SAVE BAR */}
        <div style={{ marginTop: 20, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          {formula.trim() === '' ? (
            <Alert type="info">Enter or build a formula to preview and validate it.</Alert>
          ) : validation.valid ? (
            <Alert type="success" title="Valid formula">
              <div className="mono" style={{ fontSize: 13, marginBottom: 6 }}>{validation.normalized}</div>
              <div className="subtle">
                Judges referenced: {validation.references.judges.length ? validation.references.judges.map((j) => `Judge ${j}`).join(', ') : 'None directly'}
                {' · '}
                Criteria referenced: {validation.references.criteria.length ? validation.references.criteria.join(', ') : 'None directly'}
                {validation.references.functions.length > 0 && ` · Functions: ${validation.references.functions.join(', ')}`}
              </div>
            </Alert>
          ) : (
            <Alert type="error" title="Formula has errors" details={validation.errors.map((e) => e.message)} />
          )}

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-primary"
              disabled={disabled || saving || !validation.valid}
              onClick={handleSave}
            >
              <Save size={15} />
              {saving ? 'Saving…' : 'Save Formula'}
            </button>
          </div>
        </div>
      </div>

      {/* CONTROLLED SAMPLE CALCULATION PREVIEW (§8.5) */}
      {validation.valid && competition.judgeCount > 0 && competition.criteria.length > 0 && (
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h3 className="row" style={{ gap: 6 }}>
                <Calculator size={17} />
                Sample Calculation Preview
              </h3>
              <p className="subtle" style={{ margin: 0 }}>
                For verification only — sample inputs are never saved and are never real competition results.
              </p>
            </div>
            <div style={{ textAlign: 'right' }}>
              <div className="subtle">Sample output</div>
              {sampleResult.error ? (
                <span style={{ color: 'var(--danger)', fontWeight: 600, fontSize: 14 }}>
                  <AlertCircle size={14} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {sampleResult.error}
                </span>
              ) : (
                <span className="mono" style={{ fontSize: 22, fontWeight: 700, color: 'var(--accent)' }}>
                  <CheckCircle2 size={16} style={{ verticalAlign: 'middle', marginRight: 6, color: 'var(--success)' }} />
                  {sampleResult.value?.toFixed(competition.decimalPlaces)}
                </span>
              )}
            </div>
          </div>

          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Judge</th>
                  {competition.criteria.map((c) => (
                    <th key={c.code} className="num">
                      {c.code}: {c.name} <span className="subtle">(max {c.maxScore})</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from({ length: competition.judgeCount }, (_, i) => i + 1).map((j) => (
                  <tr key={j}>
                    <td style={{ fontWeight: 500 }}>Judge {j}</td>
                    {competition.criteria.map((c) => (
                      <td key={c.code} className="num">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max={c.maxScore}
                          className="input input-score"
                          aria-label={`Sample score Judge ${j} ${c.name}`}
                          value={getSampleValue(j, c)}
                          onChange={(e) => {
                            const val = e.target.value;
                            setSampleOverrides((prev) => ({ ...prev, [`${j}:${c.code}`]: val }));
                          }}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
