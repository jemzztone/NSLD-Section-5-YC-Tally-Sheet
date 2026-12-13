import { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, Save, Send, ClipboardList } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { api } from '../api.js';

const cellKey = (ctId, crId) => `${ctId}:${crId}`;

export function JudgeSheetPage() {
  const [sheet, setSheet] = useState(null);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | error
  const [savedAt, setSavedAt] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pendingRef = useRef(new Map());
  const timerRef = useRef(null);

  useEffect(() => {
    let active = true;
    api.get('/judge/sheet')
      .then((data) => {
        if (!active) return;
        setSheet(data);
        const map = {};
        for (const s of data.scores) {
          map[cellKey(s.contestantId, s.criterionId)] = String(s.value);
        }
        setValues(map);
      })
      .catch((e) => { if (active) setError(e.message || 'Failed to load score sheet'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const flush = useCallback(async () => {
    if (pendingRef.current.size === 0) return;
    const entries = [...pendingRef.current.values()];
    pendingRef.current.clear();
    setSaveState('saving');
    setError(null);
    try {
      const res = await api.put('/judge/scores', { entries });
      setSaveState('saved');
      setSavedAt(res.savedAt);
    } catch (e) {
      setSaveState('error');
      setError(e.message || 'Failed to save draft');
    }
  }, []);

  useEffect(() => () => { if (timerRef.current) clearTimeout(timerRef.current); }, []);

  const onCellChange = (contestantId, criterion, raw) => {
    const key = cellKey(contestantId, criterion.id);
    setValues((prev) => ({ ...prev, [key]: raw }));
    setError(null);

    const trimmed = raw.trim();
    if (trimmed === '') {
      pendingRef.current.set(key, { contestantId, criterionId: criterion.id, value: null });
    } else {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 0 || n > criterion.maxScore) return;
      pendingRef.current.set(key, { contestantId, criterionId: criterion.id, value: n });
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 600);
  };

  const isCellInvalid = (ctId, cr) => {
    const raw = (values[cellKey(ctId, cr.id)] ?? '').trim();
    if (raw === '') return false;
    const n = Number(raw);
    return !Number.isFinite(n) || n < 0 || n > cr.maxScore;
  };

  const rowTotal = (ctId) => {
    if (!sheet) return 0;
    let sum = 0;
    for (const cr of sheet.criteria) {
      const n = Number((values[cellKey(ctId, cr.id)] ?? '').trim());
      if (Number.isFinite(n) && (values[cellKey(ctId, cr.id)] ?? '').trim() !== '') sum += n;
    }
    return sum;
  };

  const totalCells = sheet ? sheet.contestants.length * sheet.criteria.length : 0;
  let filledCells = 0;
  let invalidCells = 0;
  if (sheet) {
    for (const ct of sheet.contestants) {
      for (const cr of sheet.criteria) {
        const raw = (values[cellKey(ct.id, cr.id)] ?? '').trim();
        if (raw !== '') filledCells++;
        if (isCellInvalid(ct.id, cr)) invalidCells++;
      }
    }
  }

  const handleSubmit = async () => {
    setSubmitting(true);
    setError(null);
    try {
      await flush();
      const updated = await api.post('/judge/submit', {});
      setSheet(updated);
      setConfirmOpen(false);
    } catch (e) {
      setError(e.message || 'Submission failed');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const readOnly = sheet?.judge.submitted || sheet?.competition.status !== 'open';

  return (
    <Layout>
      {loading ? (
        <div className="card empty-state"><span className="spinner" /></div>
      ) : !sheet ? (
        <Alert type="error">{error || 'Unable to load score sheet.'}</Alert>
      ) : (
        <div className="stack">
          <div className="card">
            <div className="row-between">
              <div>
                <div className="subtle">
                  Judge {sheet.judge.number}{sheet.judge.name ? ` · ${sheet.judge.name}` : ''}
                  {sheet.competition.category ? ` · ${sheet.competition.category}` : ''}
                </div>
                <h1 style={{ marginTop: 2 }}>{sheet.competition.name}</h1>
                {sheet.competition.description && <p className="muted" style={{ marginBottom: 0 }}>{sheet.competition.description}</p>}
              </div>

              <div className="row">
                {!readOnly && (
                  <button type="button" className="btn btn-secondary btn-sm" onClick={flush} disabled={saveState === 'saving'}>
                    <Save size={15} />
                    {saveState === 'saving' ? 'Saving…' : 'Save Draft'}
                  </button>
                )}
                {!readOnly && (
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={invalidCells > 0 || filledCells < totalCells || totalCells === 0}
                    onClick={() => setConfirmOpen(true)}
                  >
                    <Send size={15} />
                    Submit Score Sheet
                  </button>
                )}
              </div>
            </div>

            <div className="row-between subtle" style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
              <span>Progress: <strong>{filledCells}</strong> of <strong>{totalCells}</strong> scores entered</span>
              <span>
                {sheet.judge.submitted
                  ? `Submitted ${new Date(sheet.judge.submittedAt).toLocaleString()}`
                  : saveState === 'saving'
                    ? 'Saving draft…'
                    : savedAt
                      ? `Draft saved at ${new Date(savedAt).toLocaleTimeString()}`
                      : 'Scores auto-save as you type'}
              </span>
            </div>
          </div>

          {sheet.judge.submitted && (
            <Alert type="success" title="Score sheet submitted">
              Your scores have been recorded and locked. Contact the administrator if you need the sheet returned for revision.
            </Alert>
          )}

          {!sheet.judge.submitted && sheet.competition.status !== 'open' && (
            <Alert type="warning" title="Judging is closed">
              This competition is no longer open for score entry.
            </Alert>
          )}

          {error && <Alert type="error">{error}</Alert>}
          {invalidCells > 0 && (
            <Alert type="error">
              {invalidCells} score{invalidCells === 1 ? '' : 's'} exceed the allowed range. Check highlighted fields.
            </Alert>
          )}

          {/* Criteria guide */}
          {sheet.criteria.some((c) => c.description) && (
            <div className="card card-compact">
              <div className="subtle" style={{ fontWeight: 600, marginBottom: 6 }}>Judging Criteria</div>
              <div className="grid-2" style={{ gap: 8 }}>
                {sheet.criteria.map((c) => (
                  <div key={c.id} style={{ fontSize: 13 }}>
                    <strong>{c.code} – {c.name}</strong> (max {c.maxScore}{c.weight !== null ? `, ${c.weight}%` : ''})
                    {c.description && <div className="subtle">{c.description}</div>}
                  </div>
                ))}
              </div>
            </div>
          )}

          {sheet.contestants.length === 0 ? (
            <div className="card empty-state">
              <ClipboardList size={30} />
              <h3>No contestants listed</h3>
            </div>
          ) : (
            <>
              {/* Desktop table */}
              <div className="table-wrap desktop-only">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 44 }}>#</th>
                      <th>{sheet.competition.entryType === 'group' ? 'Group / Team' : 'Contestant'}</th>
                      {sheet.criteria.map((cr) => (
                        <th key={cr.id} className="num">
                          <div>{cr.name}</div>
                          <div style={{ fontWeight: 400, textTransform: 'none' }}>
                            {cr.code} · max {cr.maxScore}{cr.weight !== null ? ` (${cr.weight}%)` : ''}
                          </div>
                        </th>
                      ))}
                      <th className="num">Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {sheet.contestants.map((ct, idx) => (
                      <tr key={ct.id}>
                        <td className="subtle">{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{ct.name}</div>
                          {ct.affiliation && <div className="subtle">{ct.affiliation}</div>}
                        </td>
                        {sheet.criteria.map((cr) => {
                          const key = cellKey(ct.id, cr.id);
                          const invalid = isCellInvalid(ct.id, cr);
                          return (
                            <td key={cr.id} className="num">
                              <input
                                type="number"
                                step="any"
                                min="0"
                                max={cr.maxScore}
                                disabled={readOnly}
                                className={`input input-score${invalid ? ' invalid' : ''}`}
                                aria-label={`${ct.name} – ${cr.name} (max ${cr.maxScore})`}
                                value={values[key] ?? ''}
                                onChange={(e) => onCellChange(ct.id, cr, e.target.value)}
                              />
                            </td>
                          );
                        })}
                        <td className="num mono" style={{ fontWeight: 600 }}>
                          {Number(rowTotal(ct.id).toFixed(2))}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile cards */}
              <div className="stack mobile-only">
                {sheet.contestants.map((ct, idx) => (
                  <div key={ct.id} className="card card-compact">
                    <div className="row-between" style={{ marginBottom: 10 }}>
                      <div>
                        <span className="subtle">#{idx + 1} </span>
                        <strong>{ct.name}</strong>
                        {ct.affiliation && <div className="subtle">{ct.affiliation}</div>}
                      </div>
                      <span className="badge badge-draft mono">Total: {Number(rowTotal(ct.id).toFixed(2))}</span>
                    </div>
                    <div className="stack-sm">
                      {sheet.criteria.map((cr) => {
                        const key = cellKey(ct.id, cr.id);
                        const invalid = isCellInvalid(ct.id, cr);
                        return (
                          <div key={cr.id} className="row-between">
                            <div>
                              <div style={{ fontWeight: 500, fontSize: 14 }}>{cr.name}</div>
                              <div className="subtle">0 – {cr.maxScore}{cr.weight !== null ? ` (${cr.weight}%)` : ''}</div>
                            </div>
                            <input
                              type="number"
                              inputMode="decimal"
                              step="any"
                              min="0"
                              max={cr.maxScore}
                              disabled={readOnly}
                              className={`input input-score${invalid ? ' invalid' : ''}`}
                              aria-label={`${ct.name} – ${cr.name}`}
                              value={values[key] ?? ''}
                              onChange={(e) => onCellChange(ct.id, cr, e.target.value)}
                            />
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}

          {!readOnly && filledCells === totalCells && totalCells > 0 && invalidCells === 0 && (
            <div className="row" style={{ justifyContent: 'flex-end' }}>
              <button type="button" className="btn btn-primary btn-lg" onClick={() => setConfirmOpen(true)}>
                <CheckCircle2 size={17} /> Submit Completed Score Sheet
              </button>
            </div>
          )}

          <ConfirmModal
            open={confirmOpen}
            title="Submit score sheet?"
            message="Once submitted, your scores will be sent to the tallying engine and locked from further editing unless returned by the administrator."
            confirmLabel="Submit Score Sheet"
            busy={submitting}
            onConfirm={handleSubmit}
            onCancel={() => setConfirmOpen(false)}
          />
        </div>
      )}
    </Layout>
  );
}
