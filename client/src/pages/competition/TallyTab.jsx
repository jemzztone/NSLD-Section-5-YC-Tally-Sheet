import { useEffect, useState, useCallback } from 'react';
import { RefreshCw, Printer, CheckCircle2, Globe } from 'lucide-react';
import { DEFAULT_GENERAL_AVERAGE_FORMULA, formatGeneralAverageExpression } from '@tally/shared';
import { Alert } from '../../components/Alert.jsx';
import { ConfirmModal } from '../../components/ConfirmModal.jsx';
import { api } from '../../api.js';

export function TallyTab({ comp, onUpdate }) {
  const [tally, setTally] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [confirmFinalize, setConfirmFinalize] = useState(false);
  const [busy, setBusy] = useState(false);

  const finalized = comp.status === 'finalized' || comp.status === 'published';

  const fetchTally = useCallback(async () => {
    const data = finalized
      ? await api.get(`/competitions/${comp.id}/results`)
      : await api.get(`/competitions/${comp.id}/tally`);
    return data;
  }, [comp.id, finalized]);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      setTally(await fetchTally());
    } catch (e) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    fetchTally()
      .then((data) => { if (active) { setTally(data); setError(null); } })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [fetchTally]);

  const doFinalize = async () => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.post(`/competitions/${comp.id}/finalize`, { confirm: true });
      setConfirmFinalize(false);
      onUpdate(updated);
    } catch (e) {
      const detailText = Array.isArray(e.details)
        ? e.details.map((d) => (typeof d === 'string' ? d : d?.message || String(d))).join(' · ')
        : '';
      setError(detailText ? `${e.message}: ${detailText}` : e.message);
      setConfirmFinalize(false);
    } finally {
      setBusy(false);
    }
  };

  const doPublish = async () => {
    setBusy(true);
    try {
      onUpdate(await api.post(`/competitions/${comp.id}/publish`, {}));
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <div className="row-between no-print">
        <div className="row">
          <button type="button" className="btn btn-secondary btn-sm" onClick={load} disabled={loading}>
            <RefreshCw size={14} /> Refresh
          </button>
          <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
            <Printer size={14} /> Print Tally Report
          </button>
        </div>
        <div className="row">
          {comp.status === 'open' && (
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy || Boolean(tally?.incomplete)}
              title={tally?.incomplete ? `Wait for all ${tally.judgeCount} configured judges to submit before finalizing` : undefined}
              onClick={() => setConfirmFinalize(true)}
            >
              <CheckCircle2 size={14} /> Finalize Results
            </button>
          )}
          {comp.status === 'finalized' && (
            <button type="button" className="btn btn-accent btn-sm" disabled={busy} onClick={doPublish}>
              <Globe size={14} /> Publish Results
            </button>
          )}
        </div>
      </div>

      {error && <Alert type="error">{error}</Alert>}

      {loading ? (
        <div className="card empty-state"><span className="spinner" /></div>
      ) : tally ? (
        <div className="card">
          <div className="row-between" style={{ marginBottom: 14 }}>
            <div>
              <div className="row" style={{ gap: 8 }}>
                <div className="subtle">
                  {finalized ? 'Official Finalized Snapshot' : 'Provisional Live Tally (Admin Only)'}
                  {' · '}
                  {tally.submittedCount} of {tally.judgeCount} judge sheets submitted
                </div>
                {!finalized && tally.incomplete && (
                  <span className="badge badge-finalized">Pending / Incomplete</span>
                )}
              </div>
              <h2 style={{ marginTop: 2 }}>{comp.name} – Standings</h2>
            </div>
            {tally.formula && (
              <div className="mono subtle" style={{ fontSize: 12 }}>
                Formula: {(tally.formula || '').trim().toUpperCase() === DEFAULT_GENERAL_AVERAGE_FORMULA
                  ? `GA = ${formatGeneralAverageExpression(tally.judgeCount)}`
                  : tally.formula}
              </div>
            )}
          </div>

          {!tally.formulaValid && (
            <Alert type="error" title="Formula is not valid" details={tally.formulaErrors} />
          )}

          {tally.rows.length === 0 ? (
            <p className="muted" style={{ marginBottom: 0 }}>No contestants to tally yet.</p>
          ) : (
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 64 }}>Rank</th>
                    <th>{comp.entryType === 'group' ? 'Group / Team' : 'Contestant'}</th>
                    {tally.judges.map((j) => (
                      <th key={j.number} className="num">
                        J{j.number}
                        <div style={{ fontWeight: 400, textTransform: 'none' }}>{j.submitted ? 'submitted' : 'pending'}</div>
                      </th>
                    ))}
                    {tally.criteria.map((c) => (
                      <th key={c.code} className="num">{c.code} avg</th>
                    ))}
                    <th className="num">Final Score</th>
                  </tr>
                </thead>
                <tbody>
                  {tally.rows.map((r) => (
                    <tr key={r.contestantId}>
                      <td style={{ fontWeight: 700 }}>
                        {r.rank ?? '—'}
                        {r.tieBreakApplied && <span className="subtle" style={{ marginLeft: 3 }}>*</span>}
                      </td>
                      <td>
                        <div style={{ fontWeight: 500 }}>{r.name}</div>
                        {r.affiliation && <div className="subtle">{r.affiliation}</div>}
                        {r.error && <div style={{ color: 'var(--danger)', fontSize: 12 }}>{r.error}</div>}
                      </td>
                      {tally.judges.map((j) => (
                        <td key={j.number} className="num mono">
                          {r.judgeTotals?.[j.number] !== null && r.judgeTotals?.[j.number] !== undefined
                            ? Number(r.judgeTotals[j.number].toFixed(2))
                            : '—'}
                        </td>
                      ))}
                      {tally.criteria.map((c) => (
                        <td key={c.code} className="num mono">
                          {r.criterionAverages?.[c.code] !== null && r.criterionAverages?.[c.code] !== undefined
                            ? Number(r.criterionAverages[c.code].toFixed(2))
                            : '—'}
                        </td>
                      ))}
                      <td className="num mono" style={{ fontWeight: 700 }}>
                        {r.displayScore !== null && r.displayScore !== undefined
                          ? r.displayScore.toFixed(tally.decimalPlaces)
                          : (tally.incomplete ? <span className="subtle" style={{ fontWeight: 500 }}>Pending</span> : '—')}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : null}

      <ConfirmModal
        open={confirmFinalize}
        title="Finalize results?"
        message="This will lock the competition and store an immutable snapshot of the calculated standings."
        confirmLabel="Finalize Results"
        busy={busy}
        onConfirm={doFinalize}
        onCancel={() => setConfirmFinalize(false)}
      />
    </div>
  );
}
