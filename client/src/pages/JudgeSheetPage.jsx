import { useEffect, useState, useCallback, useRef } from 'react';
import { CheckCircle2, ArrowRight, Send, ClipboardList, Lock, Minus, Plus } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { api } from '../api.js';
import { saveCachedGet, loadCachedGet } from '../offlineQueue.js';

const cellKey = (ctId, crId) => `${ctId}:${crId}`;
const storageKeyFor = (compId, judgeNum) => `nsld_judge_draft_${compId}_${judgeNum}`;

function readLocalDraft(key) {
  if (!key || typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(key);
    const parsed = raw ? JSON.parse(raw) : {};
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function writeLocalDraft(key, map) {
  if (!key || typeof window === 'undefined') return;
  try {
    if (!map || Object.keys(map).length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(map));
    }
  } catch {
    // Ignore storage quota / private-mode errors gracefully.
  }
}

export function JudgeSheetPage() {
  const [sheet, setSheet] = useState(null);
  const [values, setValues] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [justSubmitted, setJustSubmitted] = useState(null);
  const [saveState, setSaveState] = useState('idle'); // idle | saving | saved | offline | error
  const [savedAt, setSavedAt] = useState(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const pendingRef = useRef(new Map());
  const timerRef = useRef(null);
  const inFlightRef = useRef(null);
  const draftKeyRef = useRef(null);

  const flush = useCallback(async () => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (inFlightRef.current) {
      await inFlightRef.current;
    }

    while (pendingRef.current.size > 0) {
      const batchEntries = [...pendingRef.current.entries()];
      pendingRef.current.clear();
      const entries = batchEntries.map(([, val]) => val);
      setSaveState('saving');
      setError(null);

      let ok = true;
      const req = api.put('/judge/scores', { entries })
        .then((res) => {
          setSaveState(res?._queuedOffline ? 'offline' : 'saved');
          if (res?.savedAt) setSavedAt(res.savedAt);
          if (draftKeyRef.current) {
            const stored = readLocalDraft(draftKeyRef.current);
            for (const [k] of batchEntries) {
              if (!pendingRef.current.has(k)) delete stored[k];
            }
            writeLocalDraft(draftKeyRef.current, stored);
          }
          // Keep cached /judge/sheet scores up-to-date for offline reload & summary
          const cachedSheet = loadCachedGet('/judge/sheet');
          if (cachedSheet) {
            const nextScores = [...(cachedSheet.scores || [])];
            for (const e of entries) {
              const idx = nextScores.findIndex((s) => s.contestantId === e.contestantId && s.criterionId === e.criterionId);
              if (e.value === null) {
                if (idx >= 0) nextScores.splice(idx, 1);
              } else if (idx >= 0) {
                nextScores[idx] = { ...nextScores[idx], value: e.value };
              } else {
                nextScores.push({ contestantId: e.contestantId, criterionId: e.criterionId, value: e.value });
              }
            }
            saveCachedGet('/judge/sheet', { ...cachedSheet, scores: nextScores });
          }
        })
        .catch((e) => {
          ok = false;
          for (const [k, val] of batchEntries) {
            if (!pendingRef.current.has(k)) pendingRef.current.set(k, val);
          }
          setSaveState('error');
          setError(e.message || 'Failed to save draft');
        })
        .finally(() => {
          inFlightRef.current = null;
        });
      inFlightRef.current = req;
      await req;
      if (!ok) return false;
    }
    return true;
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/judge/sheet')
      .then((data) => {
        if (!active) return;
        setSheet(data);
        const sKey = storageKeyFor(data.competition.id, data.judge.number);
        draftKeyRef.current = sKey;

        const map = {};
        for (const s of data.scores) {
          map[cellKey(s.contestantId, s.criterionId)] = String(s.value);
        }

        // Restore any unsynced local offline drafts for unlocked contestants and queue auto-sync.
        const submittedIds = new Set(data.submittedContestantIds || []);
        const validContestants = new Set(data.contestants.map((c) => c.id));
        const validCriteria = new Set(data.criteria.map((c) => c.id));
        const stored = readLocalDraft(sKey);
        const cleaned = {};
        let restoredCount = 0;

        for (const [k, entry] of Object.entries(stored)) {
          if (
            entry
            && validContestants.has(entry.contestantId)
            && validCriteria.has(entry.criterionId)
            && !submittedIds.has(entry.contestantId)
            && !data.judge.submitted
          ) {
            cleaned[k] = entry;
            map[k] = entry.value === null ? '' : String(entry.value);
            pendingRef.current.set(k, entry);
            restoredCount++;
          }
        }
        writeLocalDraft(sKey, cleaned);
        setValues(map);

        if (restoredCount > 0) {
          flush();
        }
      })
      .catch((e) => { if (active) setError(e.message || 'Failed to load score sheet'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [flush]);

  // Auto-sync any locally backed-up draft scores the moment internet reconnects.
  useEffect(() => {
    const onOnline = () => {
      if (pendingRef.current.size > 0) flush();
    };
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('online', onOnline);
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, [flush]);

  const submittedSet = new Set(sheet?.submittedContestantIds || []);
  const totalContestants = sheet?.contestants.length || 0;
  const submittedCount = sheet ? sheet.contestants.filter((c) => submittedSet.has(c.id)).length : 0;
  const currentIndex = sheet ? sheet.contestants.findIndex((c) => !submittedSet.has(c.id)) : -1;
  const current = currentIndex >= 0 ? sheet.contestants[currentIndex] : null;
  const isLast = totalContestants > 0 && submittedCount === totalContestants - 1;
  const entryLabel = sheet?.competition.entryType === 'group' ? 'Group / Team' : 'Contestant';

  const onCellChange = (contestantId, criterion, raw) => {
    const key = cellKey(contestantId, criterion.id);
    setValues((prev) => ({ ...prev, [key]: raw }));
    setError(null);
    setJustSubmitted(null);

    const trimmed = raw.trim();
    let entry;
    if (trimmed === '') {
      entry = { contestantId, criterionId: criterion.id, value: null };
    } else {
      const n = Number(trimmed);
      if (!Number.isFinite(n) || n < 0 || n > criterion.maxScore) return;
      entry = { contestantId, criterionId: criterion.id, value: n };
    }
    pendingRef.current.set(key, entry);

    // Immediately back up draft locally so scores survive offline drops or refreshes.
    if (draftKeyRef.current) {
      const stored = readLocalDraft(draftKeyRef.current);
      stored[key] = entry;
      writeLocalDraft(draftKeyRef.current, stored);
    }

    if (typeof navigator !== 'undefined' && !navigator.onLine) {
      setSaveState('offline');
      return;
    }
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(flush, 500);
  };

  const isCellInvalid = (ctId, cr) => {
    const raw = (values[cellKey(ctId, cr.id)] ?? '').trim();
    if (raw === '') return false;
    const n = Number(raw);
    return !Number.isFinite(n) || n < 0 || n > cr.maxScore;
  };

  let currentFilled = 0;
  let currentInvalid = 0;
  let currentTotal = 0;
  let maxTotal = 0;
  if (sheet && current) {
    for (const cr of sheet.criteria) {
      maxTotal += Number(cr.maxScore);
      const raw = (values[cellKey(current.id, cr.id)] ?? '').trim();
      if (raw !== '') {
        currentFilled++;
        const n = Number(raw);
        if (Number.isFinite(n)) currentTotal += n;
      }
      if (isCellInvalid(current.id, cr)) currentInvalid++;
    }
  }

  const handleSubmitCurrent = async () => {
    if (!current) return;
    setSubmitting(true);
    setError(null);
    try {
      const saved = await flush();
      if (!saved) {
        setConfirmOpen(false);
        return;
      }
      const updated = await api.post(`/judge/contestants/${current.id}/submit`, {});
      if (draftKeyRef.current) {
        const stored = readLocalDraft(draftKeyRef.current);
        for (const k of Object.keys(stored)) {
          if (stored[k]?.contestantId === current.id) delete stored[k];
        }
        writeLocalDraft(draftKeyRef.current, stored);
      }
      setJustSubmitted(current.name);
      setSheet(updated);
      setSavedAt(null);
      setSaveState(updated?._queuedOffline ? 'offline' : 'idle');
      setConfirmOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch (e) {
      setError(e.message || 'Submission failed');
      setConfirmOpen(false);
    } finally {
      setSubmitting(false);
    }
  };

  const readOnly = sheet?.judge.submitted || sheet?.competition.status !== 'open';
  const progressPct = totalContestants > 0 ? Math.round((submittedCount / totalContestants) * 100) : 0;
  const completed = Boolean(sheet && (sheet.judge.submitted || (!current && totalContestants > 0)));

  // Build private summary of ONLY this judge's submitted scores once their sheet is completed.
  const summaryRows = (() => {
    if (!completed || !sheet) return [];
    const scoreMap = new Map();
    for (const s of sheet.scores || []) {
      scoreMap.set(cellKey(s.contestantId, s.criterionId), Number(s.value));
    }
    const rows = sheet.contestants.map((ct, idx) => {
      let total = 0;
      let complete = sheet.criteria.length > 0;
      const byCriterion = {};
      for (const cr of sheet.criteria) {
        const v = scoreMap.get(cellKey(ct.id, cr.id));
        if (v === undefined || !Number.isFinite(v)) {
          byCriterion[cr.id] = null;
          complete = false;
        } else {
          byCriterion[cr.id] = v;
          total += v;
        }
      }
      return {
        contestant: ct,
        order: idx,
        byCriterion,
        total: complete ? total : null,
      };
    });
    rows.sort((a, b) => {
      if (a.total === null && b.total === null) return a.order - b.order;
      if (a.total === null) return 1;
      if (b.total === null) return -1;
      return b.total - a.total || a.order - b.order;
    });
    for (let i = 0; i < rows.length; i++) {
      if (rows[i].total === null) {
        rows[i].rank = null;
      } else if (i > 0 && rows[i].total === rows[i - 1].total) {
        rows[i].rank = rows[i - 1].rank;
      } else {
        rows[i].rank = i + 1;
      }
    }
    return rows;
  })();
  const summaryMaxTotal = sheet
    ? sheet.criteria.reduce((acc, cr) => acc + Number(cr.maxScore), 0)
    : 0;

  return (
    <Layout narrow>
      {loading ? (
        <div className="card empty-state"><span className="spinner" /></div>
      ) : !sheet ? (
        <Alert type="error">{error || 'Unable to load score sheet.'}</Alert>
      ) : (
        <div className="stack">
          {/* Competition & Progress Header */}
          <div className="card">
            <div className="subtle">
              Judge {sheet.judge.number}{sheet.judge.name ? ` · ${sheet.judge.name}` : ''}
              {sheet.competition.category ? ` · ${sheet.competition.category}` : ''}
            </div>
            <h1 style={{ marginTop: 2, marginBottom: 4 }}>{sheet.competition.name}</h1>
            {sheet.competition.description && <p className="muted" style={{ marginBottom: 10 }}>{sheet.competition.description}</p>}

            <div style={{ marginTop: 10 }}>
              <div className="row-between subtle" style={{ marginBottom: 6 }}>
                <span>
                  Progress: <strong>{submittedCount}</strong> of <strong>{totalContestants}</strong> {entryLabel.toLowerCase()}s submitted
                </span>
                <span>{progressPct}%</span>
              </div>
              <div style={{ height: 8, background: 'var(--surface-muted)', borderRadius: 999, overflow: 'hidden' }}>
                <div style={{ width: `${progressPct}%`, height: '100%', background: 'var(--accent)', transition: 'width 0.25s' }} />
              </div>
            </div>
          </div>

          {justSubmitted && !sheet.judge.submitted && (
            <Alert type="success">
              Scores for <strong>{justSubmitted}</strong> have been submitted and locked. Now scoring the next {entryLabel.toLowerCase()}.
            </Alert>
          )}

          {error && <Alert type="error">{error}</Alert>}

          {/* Completed State */}
          {completed ? (
            <div className="stack">
              <div className="card empty-state">
                <CheckCircle2 size={38} style={{ color: 'var(--success)' }} />
                <h2>All {entryLabel}s Submitted</h2>
                <p className="muted" style={{ maxWidth: 420, margin: '0 auto 8px' }}>
                  Thank you, Judge {sheet.judge.number}. All {totalContestants} {entryLabel.toLowerCase()} scores have been recorded and locked for official tallying.
                </p>
                {sheet.judge.submittedAt && (
                  <div className="subtle">Completed {new Date(sheet.judge.submittedAt).toLocaleString()}</div>
                )}
              </div>

              {/* Private Judging Summary (visible only to this judge) */}
              <div className="card">
                <div className="row-between" style={{ marginBottom: 12, gap: 8 }}>
                  <div>
                    <h2 style={{ marginBottom: 2 }}>
                      Your Judging Summary (Judge {sheet.judge.number}{sheet.judge.name ? ` · ${sheet.judge.name}` : ''})
                    </h2>
                    <p className="subtle" style={{ margin: 0 }}>
                      <Lock size={12} style={{ verticalAlign: '-1px', marginRight: 4 }} />
                      Your submitted and locked scores for this competition.
                    </p>
                  </div>
                  <span className="badge badge-published">Locked</span>
                </div>

                <div className="table-wrap">
                  <table>
                    <thead>
                      <tr>
                        <th style={{ width: 60 }}>Rank</th>
                        <th>{entryLabel}</th>
                        {sheet.criteria.map((cr) => (
                          <th key={cr.id} className="num">
                            {cr.code}
                            <div style={{ fontWeight: 400, textTransform: 'none', fontSize: 11 }}>
                              {cr.name} (/{cr.maxScore})
                            </div>
                          </th>
                        ))}
                        <th className="num">
                          Total
                          <div style={{ fontWeight: 400, textTransform: 'none', fontSize: 11 }}>
                            /{Number(summaryMaxTotal.toFixed(2))}
                          </div>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {summaryRows.map((row) => (
                        <tr key={row.contestant.id}>
                          <td className="mono" style={{ fontWeight: 700 }}>
                            {row.rank ? `#${row.rank}` : '—'}
                          </td>
                          <td>
                            <div style={{ fontWeight: 500 }}>{row.contestant.name}</div>
                            {row.contestant.affiliation && (
                              <div className="subtle" style={{ fontSize: 12 }}>{row.contestant.affiliation}</div>
                            )}
                          </td>
                          {sheet.criteria.map((cr) => {
                            const val = row.byCriterion[cr.id];
                            return (
                              <td key={cr.id} className="num mono">
                                {val !== null && val !== undefined ? Number(val.toFixed(2)) : '—'}
                              </td>
                            );
                          })}
                          <td className="num mono" style={{ fontWeight: 700, color: 'var(--accent)' }}>
                            {row.total !== null ? Number(row.total.toFixed(2)) : '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          ) : sheet.competition.status !== 'open' ? (
            <Alert type="warning" title="Judging is closed">
              This competition is not currently open for score entry.
            </Alert>
          ) : !current ? (
            <div className="card empty-state">
              <ClipboardList size={32} />
              <h3>No {entryLabel.toLowerCase()}s listed</h3>
            </div>
          ) : (
            /* Single Active Contestant Card (Blind, One-by-One) */
            <div className="card stack">
              <div className="row-between" style={{ paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
                <div>
                  <span className="badge badge-open" style={{ marginBottom: 6 }}>
                    {entryLabel} {submittedCount + 1} of {totalContestants}
                  </span>
                  <h2 style={{ fontSize: '1.35rem', margin: 0 }}>{current.name}</h2>
                  {current.affiliation && <div className="muted" style={{ fontSize: 14 }}>{current.affiliation}</div>}
                </div>
                <div style={{ textAlign: 'right' }}>
                  <div className="subtle">Subtotal</div>
                  <div className="mono" style={{ fontSize: 20, fontWeight: 700, color: 'var(--accent)' }}>
                    {Number(currentTotal.toFixed(2))}
                    <span className="subtle" style={{ fontWeight: 400 }}> / {Number(maxTotal.toFixed(2))}</span>
                  </div>
                </div>
              </div>

              {currentInvalid > 0 && (
                <Alert type="error">
                  {currentInvalid} score{currentInvalid === 1 ? '' : 's'} exceed the allowed range. Check highlighted fields.
                </Alert>
              )}

              <div className="stack">
                {sheet.criteria.map((cr) => {
                  const key = cellKey(current.id, cr.id);
                  const raw = (values[key] ?? '').trim();
                  const hasValue = raw !== '' && Number.isFinite(Number(raw));
                  const numVal = hasValue ? Number(raw) : 0;
                  const maxNum = Number(cr.maxScore);
                  const step = maxNum <= 10 ? 0.5 : 1;
                  const pct = hasValue && maxNum > 0 ? Math.min(100, Math.max(0, (numVal / maxNum) * 100)) : 0;
                  const invalid = isCellInvalid(current.id, cr);

                  const nudge = (delta) => {
                    if (readOnly) return;
                    const base = hasValue ? numVal : 0;
                    const next = Math.min(maxNum, Math.max(0, Math.round((base + delta) * 100) / 100));
                    onCellChange(current.id, cr, String(next));
                  };

                  return (
                    <div
                      key={cr.id}
                      className={`score-slider-card${hasValue ? ' scored' : ''}${invalid ? ' invalid' : ''}`}
                    >
                      <div className="row-between" style={{ gap: 10, marginBottom: 10 }}>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 16 }}>
                            {cr.name}
                            {cr.weight !== null && <span className="subtle" style={{ fontWeight: 500 }}> ({cr.weight}%)</span>}
                          </div>
                          {cr.description && <div className="subtle">{cr.description}</div>}
                        </div>
                        <div className={`score-pill mono${hasValue ? ' active' : ''}`}>
                          <span>{hasValue ? Number(numVal.toFixed(2)) : '—'}</span>
                          <small>/ {maxNum}</small>
                        </div>
                      </div>

                      <div className="score-slider-row">
                        <button
                          type="button"
                          className="score-step-btn"
                          disabled={readOnly || (hasValue && numVal <= 0)}
                          onClick={() => nudge(-step)}
                          aria-label={`Decrease ${cr.name} by ${step}`}
                        >
                          <Minus size={18} />
                        </button>

                        <div className="score-range-wrap">
                          <input
                            type="range"
                            min="0"
                            max={maxNum}
                            step={step}
                            disabled={readOnly}
                            className={`score-range${hasValue ? ' scored' : ''}`}
                            style={{ '--slider-pct': `${pct}%` }}
                            aria-label={`${current.name} – ${cr.name} (0 to ${maxNum})`}
                            value={hasValue ? Math.min(maxNum, Math.max(0, numVal)) : 0}
                            onChange={(e) => onCellChange(current.id, cr, e.target.value)}
                          />
                          <div className="score-ticks mono">
                            <span>0</span>
                            <span>{hasValue ? `${Math.round(pct)}%` : 'Slide to score'}</span>
                            <span>{maxNum}</span>
                          </div>
                        </div>

                        <button
                          type="button"
                          className="score-step-btn"
                          disabled={readOnly || (hasValue && numVal >= maxNum)}
                          onClick={() => nudge(step)}
                          aria-label={`Increase ${cr.name} by ${step}`}
                        >
                          <Plus size={18} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="row-between subtle" style={{ paddingTop: 10, borderTop: '1px solid var(--border)', gap: 8 }}>
                <span className="row" style={{ gap: 5 }}>
                  <Lock size={13} /> Previous &amp; upcoming entries are hidden to prevent bias.
                </span>
                <span>
                  {saveState === 'saving'
                    ? 'Saving draft…'
                    : saveState === 'offline'
                      ? 'Saved locally (offline — will auto-sync)'
                      : savedAt
                        ? `Draft saved ${new Date(savedAt).toLocaleTimeString()}`
                        : `${currentFilled}/${sheet.criteria.length} criteria`}
                </span>
              </div>

              <div className="judge-actions">
                <button
                  type="button"
                  className="btn btn-primary btn-lg"
                  style={{ width: '100%' }}
                  disabled={readOnly || currentInvalid > 0 || currentFilled < sheet.criteria.length || sheet.criteria.length === 0}
                  onClick={() => setConfirmOpen(true)}
                >
                  {isLast ? (
                    <>
                      <Send size={17} /> Submit Final {entryLabel}
                    </>
                  ) : (
                    <>
                      Submit &amp; Next {entryLabel} <ArrowRight size={17} />
                    </>
                  )}
                </button>
              </div>
            </div>
          )}

          <ConfirmModal
            open={confirmOpen}
            title={`Submit scores for ${current?.name}?`}
            message={isLast
              ? `This is the last ${entryLabel.toLowerCase()}. Submitting will lock your scores for "${current?.name}" and complete your entire score sheet.`
              : `Once submitted, scores for "${current?.name}" will be locked and cannot be changed, and you will move on to the next ${entryLabel.toLowerCase()}.`}
            confirmLabel={isLast ? 'Submit & Complete' : 'Submit & Next'}
            busy={submitting}
            onConfirm={handleSubmitCurrent}
            onCancel={() => setConfirmOpen(false)}
          />
        </div>
      )}
    </Layout>
  );
}
