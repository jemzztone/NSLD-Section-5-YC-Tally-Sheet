import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Plus, Trash2, ArrowUp, ArrowDown, ListPlus } from 'lucide-react';
import { Alert } from '../../components/Alert.jsx';
import { ConfirmModal } from '../../components/ConfirmModal.jsx';
import { api } from '../../api.js';

export function ContestantsTab({ comp, onUpdate }) {
  const [name, setName] = useState('');
  const [affiliation, setAffiliation] = useState('');
  const [teamId, setTeamId] = useState('');
  const [teams, setTeams] = useState([]);
  const [bulkMode, setBulkMode] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const finalized = comp.status === 'finalized' || comp.status === 'published';
  const label = comp.entryType === 'group' ? 'Group / Team' : 'Contestant';
  const scopeLabel = comp.scope === 'church' ? 'Local Church' : 'Team';

  useEffect(() => {
    let active = true;
    api.get(`/teams?scope=${comp.scope || 'team'}`)
      .then((rows) => { if (active) setTeams(rows); })
      .catch(() => {});
    return () => { active = false; };
  }, [comp.scope]);

  const addOne = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const payload = {
        name,
        affiliation,
        teamId: teamId ? Number(teamId) : null,
      };
      onUpdate(await api.post(`/competitions/${comp.id}/contestants`, payload));
      setName('');
      setAffiliation('');
      setTeamId('');
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const assignTeam = async (contestantId, newTeamId) => {
    setBusy(true);
    setError(null);
    try {
      const tid = newTeamId ? Number(newTeamId) : null;
      const teamObj = teams.find((t) => t.id === tid);
      const body = { teamId: tid, affiliation: teamObj ? teamObj.name : '' };
      onUpdate(await api.patch(`/competitions/${comp.id}/contestants/${contestantId}`, body));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const addBulk = async (e) => {
    e.preventDefault();
    const byName = new Map(teams.map((t) => [t.name.toLowerCase(), t.id]));
    const entries = bulkText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [n, ...rest] = line.split('|');
        const aff = rest.join('|').trim();
        const matchedTeamId = byName.get(aff.toLowerCase()) ?? byName.get(n.trim().toLowerCase()) ?? null;
        return { name: n.trim(), affiliation: aff, teamId: matchedTeamId };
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

  const remove = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    try {
      onUpdate(await api.del(`/competitions/${comp.id}/contestants/${deleteTarget.id}`));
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

      {teams.length === 0 && (
        <Alert type="info" title={`No ${scopeLabel}s in master list yet`}>
          To include this competition&apos;s points in the public General Tally Sheet, add {scopeLabel}s from the{' '}
          <Link to="/admin">Admin Dashboard → Teams &amp; Local Churches</Link> tab first.
        </Alert>
      )}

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
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="ct-name">{label} Name</label>
                  <input id="ct-name" type="text" className="input" required value={name} onChange={(e) => setName(e.target.value)} />
                </div>
                <div className="field">
                  <label htmlFor="ct-team">{scopeLabel} (for General Tally)</label>
                  <select
                    id="ct-team"
                    className="select"
                    value={teamId}
                    onChange={(e) => {
                      setTeamId(e.target.value);
                      const t = teams.find((x) => String(x.id) === e.target.value);
                      if (t && !affiliation) setAffiliation(t.name);
                      if (t && !name && comp.entryType === 'group') setName(t.name);
                    }}
                  >
                    <option value="">— None —</option>
                    {teams.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
                  </select>
                </div>
                <div className="field">
                  <label htmlFor="ct-aff">Display Affiliation (optional)</label>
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
                <label htmlFor="ct-bulk">One entry per line (optional {scopeLabel} name after <code>|</code> — auto-linked if it matches the master list)</label>
                <textarea
                  id="ct-bulk"
                  className="textarea"
                  rows={5}
                  placeholder={`Entry Name | ${scopeLabel} Name\nAnother Entry | Another ${scopeLabel}`}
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
                  <th>{scopeLabel}</th>
                  <th>Affiliation</th>
                  {!finalized && <th style={{ width: 120 }}>Actions</th>}
                </tr>
              </thead>
              <tbody>
                {comp.contestants.map((c, idx) => (
                  <tr key={c.id}>
                    <td className="subtle">{idx + 1}</td>
                    <td style={{ fontWeight: 500 }}>{c.name}</td>
                    <td>
                      {finalized ? (
                        <span>{c.teamName || '—'}</span>
                      ) : (
                        <select
                          className="select"
                          style={{ minHeight: 34, padding: '4px 8px', fontSize: 13 }}
                          value={c.teamId ? String(c.teamId) : ''}
                          disabled={busy}
                          onChange={(e) => assignTeam(c.id, e.target.value)}
                          aria-label={`${scopeLabel} for ${c.name}`}
                        >
                          <option value="">— Unlinked —</option>
                          {teams.map((t) => <option key={t.id} value={String(t.id)}>{t.name}</option>)}
                        </select>
                      )}
                    </td>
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
                          <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setDeleteTarget(c)} aria-label="Remove">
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

      <ConfirmModal
        open={Boolean(deleteTarget)}
        title={`Remove "${deleteTarget?.name}"?`}
        message="Removing this contestant permanently deletes any recorded judge scores for them."
        confirmLabel="Remove"
        danger
        busy={busy}
        onConfirm={remove}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
