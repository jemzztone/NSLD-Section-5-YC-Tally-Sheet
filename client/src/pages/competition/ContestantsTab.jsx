import { useState } from 'react';
import { Plus, Trash2, ArrowUp, ArrowDown, ListPlus } from 'lucide-react';
import { Alert } from '../../components/Alert.jsx';
import { api } from '../../api.js';

export function ContestantsTab({ comp, onUpdate }) {
  const [name, setName] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  const finalized = comp.status === 'finalized' || comp.status === 'published';
  const label = comp.entryType === 'group' ? 'Group / Team' : 'Contestant';

  const addOne = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.post(`/competitions/${comp.id}/contestants`, { name, affiliation }));
      setName('');
      setAffiliation('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addBulk = async (e) => {
    e.preventDefault();
    const entries = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [n, ...rest] = line.split('|');
        return { name: n.trim(), affiliation: rest.join('|').trim() };
      })
      .filter((x) => x.name);
    if (!entries.length) return;
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.post(`/competitions/${comp.id}/contestants/bulk`, { entries }));
      setBulkText('');
      setBulkMode(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (cid) => {
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.del(`/competitions/${comp.id}/contestants/${cid}`));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const move = async (idx, delta) => {
    const target = idx + delta;
    if (target < 0 || target >= comp.contestants.length) return;
    const ids = comp.contestants.map((c) => c.id);
    [ids[idx], ids[target]] = [ids[target], ids[idx]];
    setBusy(true);
    try {
      onUpdate(await api.put(`/competitions/${comp.id}/contestants/order`, { ids }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      {error && <Alert type="error">{error}</Alert>}

      {!finalized && (
        <div className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <h2>Add {label}s</h2>
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setBulkMode((v) => !v)}>
              <ListPlus size={15} /> {bulkMode ? 'Single Entry' : 'Bulk Add'}
            </button>
          </div>

          {!bulkMode ? (
            <form onSubmit={addOne}>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="ct-name">{label} Name</label>
                  <input id="ct-name" type="text" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ct-aff">Church / District / Affiliation (optional)</label>
                  <input id="ct-aff" type="text" className="input" value={affiliation} onChange={(e) => setAffiliation(e.target.value)} />
                </div>
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={busy}>
                  <Plus size={15} /> Add {label}
                </button>
              </div>
            </form>
          ) : (
            <form onSubmit={addBulk}>
              <div className="field">
                <label htmlFor="ct-bulk">One entry per line (optional affiliation after <code>|</code>)</label>
                <textarea
                  id="ct-bulk"
                  className="textarea"
                  rows={5}
                  placeholder={'Contestant Name | Church or District\nAnother Name | Another Church'}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                />
              </div>
              <div className="row" style={{ justifyContent: 'flex-end' }}>
                <button type="submit" className="btn btn-primary" disabled={busy || !bulkText.trim()}>
                  <Plus size={15} /> Add All
                </button>
              </div>
            </form>
          )}
        </div>
      )}

      <div className="card">
        <h2 style={{ marginBottom: 12 }}>{label} List ({comp.contestants.length})</h2>
        {comp.contestants.length === 0 ? (
          <p className="muted" style={{ marginBottom: 0 }}>No {label.toLowerCase()}s added yet.</p>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 50 }}>#</th>
                  <th>Name</th>
                  <th>Affiliation</th>
                  {!finalized && <th style={{ width: 120 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {comp.contestants.map((c, idx) => (
                  <tr key={c.id}>
                    <td className="subtle">{idx + 1}</td>
                    <td style={{ fontWeight: 500 }}>{c.name}</td>
                    <td className="muted">{c.affiliation || '—'}</td>
                    {!finalized && (
                      <td>
                        <div className="row" style={{ gap: 4 }}>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || idx === 0} onClick={() => move(idx, -1)} aria-label="Move up">
                            <ArrowUp size={14} />
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy || idx === comp.contestants.length - 1} onClick={() => move(idx, 1)} aria-label="Move down">
                            <ArrowDown size={14} />
                          </button>
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => remove(c.id)} aria-label="Remove">
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
