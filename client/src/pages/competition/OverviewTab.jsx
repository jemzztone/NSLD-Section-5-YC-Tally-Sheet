import { useState, useEffect } from 'react';
import {
  Save, Radio, LockOpen, CheckCircle2, Globe, EyeOff, RotateCcw, Trash2, History, XCircle, Plus, X,
} from 'lucide-react';
import { Alert } from '../../components/Alert.jsx';
import { ConfirmModal } from '../../components/ConfirmModal.jsx';
import { api } from '../../api.js';

export function OverviewTab({ comp, onUpdate, onDeleted }) {
  const [form, setForm] = useState({
    name: comp.name,
    category: comp.category,
    entryType: comp.entryType,
    scope: comp.scope || 'team',
    description: comp.description,
    rankingOrder: comp.rankingOrder,
    tieBreakMode: comp.tieBreakMode,
    tieBreakCriteria: comp.tieBreakCriteria,
    decimalPlaces: comp.decimalPlaces,
  });
  const [rankRows, setRankRows] = useState(() => Object.entries(comp.rankPoints || {})
    .sort(([a], [b]) => Number(a) - Number(b))
    .map(([rank, points]) => ({ rank, points: String(points) })));
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [modal, setModal] = useState(null); // { action, title, message, label, danger }
  const [busy, setBusy] = useState(false);
  const [audit, setAudit] = useState([]);

  useEffect(() => {
    let active = true;
    api.get(`/competitions/${comp.id}/audit`)
      .then((rows) => { if (active) setAudit(rows); })
      .catch(() => {});
    return () => { active = false; };
  }, [comp.id, comp.updatedAt]);

  const finalized = comp.status === 'finalized' || comp.status === 'published';
  const scoringLocked = finalized || comp.configLocked;

  const saveSettings = async (e) => {
    e.preventDefault();
    setSaving(true);
    setMsg(null);
    setErr(null);
    try {
      const rankPoints = {};
      for (const r of rankRows) {
        const rk = String(r.rank).trim();
        const pt = Number(r.points);
        if (/^[1-9]\d{0,1}$/.test(rk) && Number.isFinite(pt) && pt >= 0) {
          rankPoints[rk] = pt;
        }
      }
      const payload = {
        name: form.name,
        category: form.category,
        entryType: form.entryType,
        scope: form.scope,
        rankPoints,
        description: form.description,
      };
      if (!scoringLocked) {
        payload.rankingOrder = form.rankingOrder;
        payload.tieBreakMode = form.tieBreakMode;
        payload.tieBreakCriteria = form.tieBreakMode === 'criteria' ? form.tieBreakCriteria : [];
        payload.decimalPlaces = Number(form.decimalPlaces);
      }
      const updated = await api.patch(`/competitions/${comp.id}`, payload);
      onUpdate(updated);
      setMsg('Competition settings saved.');
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setSaving(false);
    }
  };

  const toggleTieCriterion = (cid) => {
    setForm((prev) => {
      const has = prev.tieBreakCriteria.includes(cid);
      return {
        ...prev,
        tieBreakCriteria: has
          ? prev.tieBreakCriteria.filter((x) => x !== cid)
          : [...prev.tieBreakCriteria, cid],
      };
    });
  };

  const runAction = async (path, body = {}, isDelete = false) => {
    setBusy(true);
    setErr(null);
    setMsg(null);
    try {
      if (isDelete) {
        await api.del(`/competitions/${comp.id}`, { confirm: true });
        onDeleted();
        return;
      }
      const updated = await api.post(`/competitions/${comp.id}/${path}`, body);
      onUpdate(updated);
      setModal(null);
      setMsg('Status updated.');
    } catch (e2) {
      setErr(e2.details ? `${e2.message}: ${e2.details.join(' · ')}` : e2.message);
      setModal(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {err && <Alert type="error">{err}</Alert>}
      {msg && <Alert type="success">{msg}</Alert>}

      {/* Readiness & Lifecycle */}
      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <h2>Competition Lifecycle</h2>
            <p className="subtle" style={{ margin: 0 }}>
              Configuration version v{comp.configVersion} · {comp.judges.filter((j) => j.submitted).length} of {comp.judgeCount} judge sheets submitted
            </p>
          </div>
          <div className="row">
            {comp.status === 'draft' && (
              <button
                type="button"
                className="btn btn-accent"
                disabled={!comp.readiness.ready || busy}
                onClick={() => runAction('open')}
              >
                <Radio size={15} /> Open for Judging
              </button>
            )}
            {comp.status === 'open' && (
              <>
                <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => runAction('close')}>
                  <XCircle size={15} /> Close Judging
                </button>
                <button
                  type="button"
                  className="btn btn-primary"
                  disabled={busy}
                  onClick={() => setModal({
                    title: 'Finalize results?',
                    message: 'This creates an immutable snapshot of the current tallied standings and locks the competition.',
                    label: 'Finalize Results',
                    run: () => runAction('finalize', { confirm: true }),
                  })}
                >
                  <CheckCircle2 size={15} /> Finalize Results
                </button>
              </>
            )}
            {comp.status === 'finalized' && (
              <>
                <button
                  type="button"
                  className="btn btn-secondary"
                  disabled={busy}
                  onClick={() => setModal({
                    title: 'Reopen competition?',
                    message: 'Reopening removes the finalized snapshot from active status so judging or adjustments can continue.',
                    label: 'Reopen',
                    run: () => runAction('reopen', { confirm: true }),
                  })}
                >
                  <RotateCcw size={15} /> Reopen
                </button>
                <button type="button" className="btn btn-primary" disabled={busy} onClick={() => runAction('publish')}>
                  <Globe size={15} /> Publish Results
                </button>
              </>
            )}
            {comp.status === 'published' && (
              <button type="button" className="btn btn-secondary" disabled={busy} onClick={() => runAction('unpublish')}>
                <EyeOff size={15} /> Unpublish
              </button>
            )}
            {comp.configLocked && !finalized && (
              <button
                type="button"
                className="btn btn-danger-outline"
                disabled={busy}
                onClick={() => setModal({
                  title: 'Unlock scoring configuration?',
                  message: 'At least one judge has already submitted a sheet. Unlocking allows editing criteria, judge count, or formula and is recorded in the audit log.',
                  label: 'Unlock Configuration',
                  danger: true,
                  run: () => runAction('unlock', { confirm: true }),
                })}
              >
                <LockOpen size={15} /> Unlock Config
              </button>
            )}
          </div>
        </div>

        {!comp.readiness.ready && comp.status === 'draft' && (
          <Alert type="warning" title="Required before opening for judging" details={comp.readiness.errors} />
        )}
        {comp.readiness.warnings?.length > 0 && (
          <Alert type="info" title="Configuration notices" details={comp.readiness.warnings} />
        )}
      </div>

      {/* General & Scoring Rules */}
      <form className="card" onSubmit={saveSettings}>
        <h2 style={{ marginBottom: 14 }}>Competition Details &amp; Ranking Rules</h2>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ov-name">Competition Name</label>
            <input
              id="ov-name"
              type="text"
              className="input"
              required
              disabled={finalized}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>
          <div className="field">
            <label htmlFor="ov-cat">Category</label>
            <input
              id="ov-cat"
              type="text"
              className="input"
              disabled={finalized}
              value={form.category}
              onChange={(e) => setForm({ ...form, category: e.target.value })}
            />
          </div>
        </div>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="ov-scope">General Tally Category</label>
            <select
              id="ov-scope"
              className="select"
              disabled={finalized}
              value={form.scope}
              onChange={(e) => setForm({ ...form, scope: e.target.value })}
            >
              <option value="team">Team Events</option>
              <option value="church">Local Church Competitions</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ov-type">Entry Type</label>
            <select
              id="ov-type"
              className="select"
              disabled={finalized}
              value={form.entryType}
              onChange={(e) => setForm({ ...form, entryType: e.target.value })}
            >
              <option value="individual">Individual Contestants</option>
              <option value="group">Groups / Teams</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ov-desc">Description</label>
            <input
              id="ov-desc"
              type="text"
              className="input"
              disabled={finalized}
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
            />
          </div>
        </div>

        {/* General Tally Points by Rank */}
        <div style={{ marginTop: 14, paddingTop: 14, borderTop: '1px solid var(--border)' }}>
          <div className="row-between" style={{ marginBottom: 8 }}>
            <div>
              <h3 style={{ margin: 0 }}>General Tally Sheet – Points by Rank</h3>
              <span className="field-hint">
                Configure how many points each rank earns toward the overall {form.scope === 'church' ? 'Local Church' : 'Team'} Standing.
              </span>
            </div>
            {!finalized && (
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => {
                  const nextRank = rankRows.length ? Math.max(...rankRows.map((r) => Number(r.rank) || 0)) + 1 : 1;
                  setRankRows((prev) => [...prev, { rank: String(nextRank), points: '' }]);
                }}
              >
                <Plus size={14} /> Add Rank
              </button>
            )}
          </div>
          {rankRows.length === 0 ? (
            <p className="subtle" style={{ marginBottom: 8 }}>No rank points configured yet. Click &ldquo;Add Rank&rdquo; to assign points (e.g. Rank 1 = 10 pts).</p>
          ) : (
            <div className="op-grid" style={{ marginBottom: 8 }}>
              {rankRows.map((row, idx) => (
                <div key={idx} className="row" style={{ gap: 6, padding: '6px 10px', border: '1px solid var(--border)', borderRadius: 6, background: 'var(--surface-muted)' }}>
                  <span className="subtle">Rank</span>
                  <input
                    type="number"
                    min="1"
                    max="99"
                    className="input"
                    style={{ width: 58, minHeight: 32, padding: '4px 6px' }}
                    disabled={finalized}
                    value={row.rank}
                    onChange={(e) => setRankRows((prev) => prev.map((x, i) => (i === idx ? { ...x, rank: e.target.value } : x)))}
                    aria-label="Rank number"
                  />
                  <span className="subtle">=</span>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    className="input"
                    style={{ width: 72, minHeight: 32, padding: '4px 6px' }}
                    placeholder="pts"
                    disabled={finalized}
                    value={row.points}
                    onChange={(e) => setRankRows((prev) => prev.map((x, i) => (i === idx ? { ...x, points: e.target.value } : x)))}
                    aria-label="Points for rank"
                  />
                  <span className="subtle">pts</span>
                  {!finalized && (
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ padding: '2px 4px', minHeight: 26 }}
                      onClick={() => setRankRows((prev) => prev.filter((_, i) => i !== idx))}
                      aria-label="Remove rank row"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="grid-3" style={{ marginTop: 8 }}>
          <div className="field">
            <label htmlFor="ov-order">Ranking Order</label>
            <select
              id="ov-order"
              className="select"
              disabled={scoringLocked}
              value={form.rankingOrder}
              onChange={(e) => setForm({ ...form, rankingOrder: e.target.value })}
            >
              <option value="desc">Highest score first</option>
              <option value="asc">Lowest score first</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="ov-dec">Decimal Places</label>
            <select
              id="ov-dec"
              className="select"
              disabled={scoringLocked}
              value={form.decimalPlaces}
              onChange={(e) => setForm({ ...form, decimalPlaces: Number(e.target.value) })}
            >
              {[0, 1, 2, 3, 4].map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ov-tie">Tie-Breaking Rule</label>
            <select
              id="ov-tie"
              className="select"
              disabled={scoringLocked}
              value={form.tieBreakMode}
              onChange={(e) => setForm({ ...form, tieBreakMode: e.target.value })}
            >
              <option value="shared">Shared rank (1, 1, 3)</option>
              <option value="criteria">Priority criteria average</option>
            </select>
          </div>
        </div>

        {form.tieBreakMode === 'criteria' && (
          <div className="field" style={{ marginTop: 8 }}>
            <label>Tie-Break Criteria Priority (click in order of priority)</label>
            <div className="op-grid">
              {comp.criteria.map((c) => {
                const idx = form.tieBreakCriteria.indexOf(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={scoringLocked}
                    className={`btn btn-sm ${idx >= 0 ? 'btn-accent' : 'btn-secondary'}`}
                    onClick={() => toggleTieCriterion(c.id)}
                  >
                    {idx >= 0 ? `#${idx + 1} ` : ''}{c.code}: {c.name}
                  </button>
                );
              })}
              {comp.criteria.length === 0 && <span className="subtle">Add judging criteria first.</span>}
            </div>
          </div>
        )}

        <div className="row-between" style={{ marginTop: 16, paddingTop: 16, borderTop: '1px solid var(--border)' }}>
          <button
            type="button"
            className="btn btn-danger-outline btn-sm"
            onClick={() => setModal({
              title: 'Delete competition?',
              message: `Permanently delete "${comp.name}" along with all its criteria, judges, contestants, and recorded scores?`,
              label: 'Delete Permanently',
              danger: true,
              run: () => runAction('', {}, true),
            })}
          >
            <Trash2 size={14} /> Delete Competition
          </button>

          <button type="submit" className="btn btn-primary" disabled={finalized || saving}>
            <Save size={15} /> {saving ? 'Saving…' : 'Save Settings'}
          </button>
        </div>
      </form>

      {/* Audit log */}
      {audit.length > 0 && (
        <div className="card">
          <h3 className="row" style={{ gap: 6, marginBottom: 10 }}>
            <History size={16} /> Audit Log
          </h3>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Time</th>
                  <th>Actor</th>
                  <th>Action</th>
                </tr>
              </thead>
              <tbody>
                {audit.slice(0, 20).map((a) => (
                  <tr key={a.id}>
                    <td className="subtle" style={{ whiteSpace: 'nowrap' }}>{new Date(a.createdAt).toLocaleString()}</td>
                    <td className="mono" style={{ fontSize: 13 }}>{a.actor}</td>
                    <td style={{ fontSize: 13 }}>{a.action}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      <ConfirmModal
        open={Boolean(modal)}
        title={modal?.title || ''}
        message={modal?.message || ''}
        confirmLabel={modal?.label}
        danger={modal?.danger}
        busy={busy}
        onConfirm={() => modal?.run()}
        onCancel={() => setModal(null)}
      />
    </div>
  );
}
