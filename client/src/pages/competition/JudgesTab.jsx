import { useState } from 'react';
import { Link } from 'react-router';
import { KeyRound, Copy, Check, RotateCcw, Printer, Save } from 'lucide-react';
import { Alert } from '../../components/Alert.jsx';
import { ConfirmModal } from '../../components/ConfirmModal.jsx';
import { api } from '../../api.js';

export function JudgesTab({ comp, disabled, onUpdate }) {
  const [count, setCount] = useState(comp.judgeCount ? String(comp.judgeCount) : '');
  const [names, setNames] = useState(() => Object.fromEntries(comp.judges.map((j) => [j.id, j.name])));
  const [issuedCodes, setIssuedCodes] = useState([]);
  const [copiedId, setCopiedId] = useState(null);
  const [returnTarget, setReturnTarget] = useState(null);
  const [regenTarget, setRegenTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const finalized = comp.status === 'finalized' || comp.status === 'published';

  const saveCount = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await api.put(`/competitions/${comp.id}/judges`, { count: Number(count) });
      onUpdate(updated);
      setNames(Object.fromEntries(updated.judges.map((j) => [j.id, j.name])));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const saveName = async (judgeId) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.patch(`/competitions/${comp.id}/judges/${judgeId}`, { name: names[judgeId] ?? '' });
      onUpdate(updated);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const generateAll = async (regenerate = false) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post(`/competitions/${comp.id}/judges/codes`, { regenerate });
      const fresh = res.issuedCodes || [];
      if (regenerate) {
        setIssuedCodes(fresh);
      } else {
        const freshIds = new Set(fresh.map((x) => x.judgeId));
        setIssuedCodes((prev) => [...prev.filter((x) => !freshIds.has(x.judgeId)), ...fresh]);
      }
      onUpdate(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const generateOne = async (judgeId) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api.post(`/competitions/${comp.id}/judges/${judgeId}/code`, {});
      setIssuedCodes((prev) => [
        ...prev.filter((x) => x.judgeId !== judgeId),
        ...(res.issuedCodes || []),
      ]);
      onUpdate(res);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const returnSheet = async () => {
    if (!returnTarget) return;
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.post(`/competitions/${comp.id}/judges/${returnTarget.id}/return`, { confirm: true }));
      setReturnTarget(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const copyCode = async (id, code) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch { /* ignore */ }
  };

  const codeByJudge = Object.fromEntries(issuedCodes.map((c) => [c.judgeId, c.code]));

  return (
    <div className="stack">
      {error && <Alert type="error">{error}</Alert>}

      <form className="card" onSubmit={saveCount}>
        <h2 style={{ marginBottom: 6 }}>Judge Count</h2>
        <p className="subtle" style={{ marginBottom: 12 }}>
          Specify how many judges will score this competition. No judge count is assumed by default.
        </p>
        <div className="row">
          <input
            type="number"
            min="1"
            max="50"
            className="input"
            style={{ maxWidth: 140 }}
            placeholder="e.g. 3"
            required
            disabled={disabled}
            value={count}
            onChange={(e) => setCount(e.target.value)}
            aria-label="Number of judges"
          />
          <button type="submit" className="btn btn-primary" disabled={disabled || busy || !count}>
            <Save size={15} /> Set Judge Count
          </button>
        </div>
      </form>

      {issuedCodes.length > 0 && (
        <Alert type="warning" title="Save these access codes now">
          Access codes are stored hashed and cannot be viewed again after you leave this page. You can regenerate a code anytime if needed.
        </Alert>
      )}

      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2>Judge Slots ({comp.judges.length})</h2>
          <div className="row">
            <Link to={`/admin/competitions/${comp.id}/print/sheet`} className="btn btn-secondary btn-sm">
              <Printer size={14} /> Blank Score Sheet
            </Link>
            {!finalized && comp.judges.length > 0 && (
              <button type="button" className="btn btn-accent btn-sm" disabled={busy} onClick={() => generateAll(false)}>
                <KeyRound size={14} /> Generate Missing Codes
              </button>
            )}
          </div>
        </div>

        {comp.judges.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>Set a judge count above to generate judge slots.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 70 }}>Slot</th>
                  <th>Judge Name (optional)</th>
                  <th>Access Code</th>
                  <th>Status</th>
                  <th style={{ width: 200 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {comp.judges.map((j) => {
                  const freshCode = codeByJudge[j.id];
                  return (
                    <tr key={j.id}>
                      <td className="mono" style={{ fontWeight: 600 }}>J{j.number}</td>
                      <td>
                        <div className="row" style={{ gap: 6 }}>
                          <input
                            type="text"
                            className="input"
                            style={{ minWidth: 140 }}
                            placeholder={`Judge ${j.number}`}
                            disabled={finalized}
                            value={names[j.id] ?? j.name ?? ''}
                            onChange={(e) => setNames({ ...names, [j.id]: e.target.value })}
                          />
                          {!finalized && (names[j.id] ?? j.name) !== j.name && (
                            <button type="button" className="btn btn-secondary btn-sm" disabled={busy} onClick={() => saveName(j.id)}>
                              Save
                            </button>
                          )}
                        </div>
                      </td>
                      <td>
                        {freshCode ? (
                          <div className="row" style={{ gap: 6 }}>
                            <span className="mono" style={{ fontWeight: 700, fontSize: 14 }}>{freshCode}</span>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => copyCode(j.id, freshCode)} aria-label="Copy code">
                              {copiedId === j.id ? <Check size={14} /> : <Copy size={14} />}
                            </button>
                          </div>
                        ) : j.hasCode ? (
                          <span className="subtle">Issued (hidden)</span>
                        ) : (
                          <span className="subtle">Not generated</span>
                        )}
                      </td>
                      <td>
                        {j.submitted ? (
                          <span className="badge badge-published">Submitted</span>
                        ) : (
                          <span className="badge badge-draft">Pending</span>
                        )}
                      </td>
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          {!finalized && (
                            <button
                              type="button"
                              className="btn btn-secondary btn-sm"
                              disabled={busy}
                              onClick={() => (j.hasCode ? setRegenTarget(j) : generateOne(j.id))}
                            >
                              <KeyRound size={13} /> {j.hasCode ? 'Regenerate' : 'Generate'}
                            </button>
                          )}
                          {j.submitted && comp.status === 'open' && (
                            <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setReturnTarget(j)} title="Return sheet for revision">
                              <RotateCcw size={13} /> Return
                            </button>
                          )}
                          <Link to={`/admin/competitions/${comp.id}/print/sheet/${j.id}`} className="btn btn-ghost btn-sm" title="Print judge sheet">
                            <Printer size={13} />
                          </Link>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(returnTarget)}
        title={`Return Judge ${returnTarget?.number}'s sheet?`}
        message="Returning the sheet unlocks it so the judge can revise and resubmit their scores."
        confirmLabel="Return Sheet"
        busy={busy}
        onConfirm={returnSheet}
        onCancel={() => setReturnTarget(null)}
      />

      <ConfirmModal
        open={Boolean(regenTarget)}
        title={`Regenerate code for Judge ${regenTarget?.number}?`}
        message="Generating a new access code immediately invalidates their previous code and signs out any active session for this judge."
        confirmLabel="Regenerate Code"
        danger
        busy={busy}
        onConfirm={async () => {
          const target = regenTarget;
          setRegenTarget(null);
          if (target) await generateOne(target.id);
        }}
        onCancel={() => setRegenTarget(null)}
      />
    </div>
  );
}
