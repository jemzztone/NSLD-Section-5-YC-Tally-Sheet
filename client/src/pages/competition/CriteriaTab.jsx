import { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, Pencil, Check, X } from 'lucide-react';
import { Alert } from '../../components/Alert.jsx';
import { ConfirmModal } from '../../components/ConfirmModal.jsx';
import { api } from '../../api.js';

export function CriteriaTab({ comp, disabled, onUpdate }) {
  const [form, setForm] = useState({ name: '', description: '', maxScore: '', weight: '' });
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState({});
  const [deleteTarget, setDeleteTarget] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const finalized = comp.status === 'finalized' || comp.status === 'published';

  const addCriterion = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const updated = await api.post(`/competitions/${comp.id}/criteria`, {
        name: form.name,
        description: form.description,
        maxScore: Number(form.maxScore),
        weight: form.weight.trim() === '' ? null : Number(form.weight),
      });
      onUpdate(updated);
      setForm({ name: '', description: '', maxScore: '', weight: '' });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startEdit = (c) => {
    setEditingId(c.id);
    setEditForm({
      name: c.name,
      description: c.description,
      maxScore: String(c.maxScore),
      weight: c.weight === null ? '' : String(c.weight),
    });
  };

  const saveEdit = async (cid) => {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.patch(`/competitions/${comp.id}/criteria/${cid}`, {
        name: editForm.name,
        description: editForm.description,
        maxScore: Number(editForm.maxScore),
        weight: editForm.weight.trim() === '' ? null : Number(editForm.weight),
      });
      onUpdate(updated);
      setEditingId(null);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.del(`/competitions/${comp.id}/criteria/${deleteTarget.id}`));
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  const move = async (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= comp.criteria.length) return;
    const ids = comp.criteria.map((c) => c.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    setBusy(true);
    try {
      onUpdate(await api.put(`/competitions/${comp.id}/criteria/order`, { ids }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const totalWeight = comp.criteria.reduce((acc, c) => acc + (c.weight ? Number(c.weight) : 0), 0);
  const totalMax = comp.criteria.reduce((acc, c) => acc + Number(c.maxScore), 0);

  return (
    <div className="stack">
      {error && <Alert type="error">{error}</Alert>}

      {!disabled && (
        <form className="card" onSubmit={addCriterion}>
          <h2 style={{ marginBottom: 12 }}>Add Judging Criterion</h2>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="cr-name">Criterion Name</label>
              <input
                id="cr-name"
                type="text"
                className="input"
                required
                value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="cr-desc">Description (optional)</label>
              <input
                id="cr-desc"
                type="text"
                className="input"
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
              />
            </div>
          </div>
          <div className="grid-2">
            <div className="field">
              <label htmlFor="cr-max">Maximum Score</label>
              <input
                id="cr-max"
                type="number"
                step="any"
                min="0.0001"
                className="input"
                required
                value={form.maxScore}
                onChange={(e) => setForm({ ...form, maxScore: e.target.value })}
              />
            </div>
            <div className="field">
              <label htmlFor="cr-weight">Percentage Allocation % (optional)</label>
              <input
                id="cr-weight"
                type="number"
                step="any"
                min="0"
                max="100"
                className="input"
                placeholder="Optional"
                value={form.weight}
                onChange={(e) => setForm({ ...form, weight: e.target.value })}
              />
            </div>
          </div>
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              <Plus size={15} /> Add Criterion
            </button>
          </div>
        </form>
      )}

      <div className="card">
        <div className="row-between" style={{ marginBottom: 12 }}>
          <h2>Configured Criteria ({comp.criteria.length})</h2>
          {comp.criteria.length > 0 && (
            <div className="subtle">
              Total max score: <strong>{Number(totalMax.toFixed(2))}</strong>
              {totalWeight > 0 && <> · Total allocation: <strong>{Number(totalWeight.toFixed(2))}%</strong></>}
            </div>
          )}
        </div>

        {comp.criteria.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>No judging criteria configured yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 64 }}>Code</th>
                  <th>Criterion</th>
                  <th className="num">Max Score</th>
                  <th className="num">Allocation</th>
                  <th style={{ width: 150 }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {comp.criteria.map((c, idx) => (
                  <tr key={c.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{c.code}</td>
                    <td>
                      {editingId === c.id ? (
                        <div className="stack-sm">
                          <input className="input" value={editForm.name} onChange={(e) => setEditForm({ ...editForm, name: e.target.value })} />
                          <input className="input" placeholder="Description" value={editForm.description} onChange={(e) => setEditForm({ ...editForm, description: e.target.value })} />
                        </div>
                      ) : (
                        <>
                          <div style={{ fontWeight: 500 }}>{c.name}</div>
                          {c.description && <div className="subtle">{c.description}</div>}
                        </>
                      )}
                    </td>
                    <td className="num mono">
                      {editingId === c.id ? (
                        <input type="number" step="any" className="input input-score" value={editForm.maxScore} onChange={(e) => setEditForm({ ...editForm, maxScore: e.target.value })} />
                      ) : c.maxScore}
                    </td>
                    <td className="num mono">
                      {editingId === c.id ? (
                        <input type="number" step="any" className="input input-score" placeholder="—" value={editForm.weight} onChange={(e) => setEditForm({ ...editForm, weight: e.target.value })} />
                      ) : (c.weight !== null ? `${c.weight}%` : '—')}
                    </td>
                    <td>
                      <div className="row" style={{ gap: 4 }}>
                        {editingId === c.id ? (
                          <>
                            <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={() => saveEdit(c.id)} aria-label="Save">
                              <Check size={14} />
                            </button>
                            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEditingId(null)} aria-label="Cancel">
                              <X size={14} />
                            </button>
                          </>
                        ) : (
                          <>
                            {!finalized && (
                              <>
                                <button type="button" className="btn btn-ghost btn-sm" disabled={busy || idx === 0} onClick={() => move(idx, -1)} aria-label="Move up">
                                  <ArrowUp size={14} />
                                </button>
                                <button type="button" className="btn btn-ghost btn-sm" disabled={busy || idx === comp.criteria.length - 1} onClick={() => move(idx, 1)} aria-label="Move down">
                                  <ArrowDown size={14} />
                                </button>
                              </>
                            )}
                            {!disabled && (
                              <>
                                <button type="button" className="btn btn-ghost btn-sm" onClick={() => startEdit(c)} aria-label="Edit">
                                  <Pencil size={14} />
                                </button>
                                <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setDeleteTarget(c)} aria-label="Delete">
                                  <Trash2 size={14} />
                                </button>
                              </>
                            )}
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Delete criterion "${deleteTarget?.name}"?`}
        message="Deleting this criterion permanently removes any recorded judge scores for it and may affect formulas referencing its code."
        confirmLabel="Delete Criterion"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
