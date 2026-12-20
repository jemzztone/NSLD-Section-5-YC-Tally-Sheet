import { useState } from 'react';
import { Plus, Trash2, Users } from 'lucide-react';
import { Alert } from './Alert.jsx';
import { ConfirmModal } from './ConfirmModal.jsx';
import { api } from '../api.js';

export function FacilitatorsSection({ facilitators, onFacilitatorsChange }) {
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const onCreate = async (e) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      const created = await api.post('/facilitators', {
        username: username.trim(),
        name: name.trim(),
        password,
      });
      onFacilitatorsChange((prev) => [created, ...prev]);
      setUsername('');
      setName('');
      setPassword('');
      setMsg(`Facilitator account "${created.username}" created. They can sign in at /facilitator/login.`);
    } catch (err) {
      const detailText = Array.isArray(err.details)
        ? err.details.map((d) => (typeof d === 'string' ? d : d?.message || String(d))).join(' · ')
        : '';
      setError(detailText ? `${err.message}: ${detailText}` : (err.message || 'Failed to create facilitator'));
    } finally {
      setBusy(false);
    }
  };

  const onDelete = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await api.del(`/facilitators/${deleteTarget.id}`);
      onFacilitatorsChange((prev) => prev.filter((f) => f.id !== deleteTarget.id));
      setDeleteTarget(null);
    } catch (err) {
      setError(err.message || 'Failed to remove facilitator');
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="stack">
      <form className="card" onSubmit={onCreate}>
        <h2 style={{ marginBottom: 4 }}>Add Facilitator Account</h2>
        <p className="subtle" style={{ marginTop: 0, marginBottom: 14 }}>
          Facilitators can input Manual Tally / Games points, manage Contestants, and manage Teams / Local Churches. They cannot modify judging formulas, criteria, judges, or finalize/publish competitions.
        </p>

        {error && <Alert type="error">{error}</Alert>}
        {msg && <Alert type="success">{msg}</Alert>}

        <div className="grid-3">
          <div className="field">
            <label htmlFor="fac-new-user">Username</label>
            <input
              id="fac-new-user"
              type="text"
              className="input"
              required
              minLength={3}
              maxLength={60}
              placeholder="e.g. games_lead"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fac-new-name">Display Name (optional)</label>
            <input
              id="fac-new-name"
              type="text"
              className="input"
              maxLength={120}
              placeholder="e.g. Sports Committee"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="fac-new-pass">Password (min 8 chars)</label>
            <input
              id="fac-new-pass"
              type="password"
              className="input"
              required
              minLength={8}
              maxLength={200}
              placeholder="••••••••"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>
        </div>

        <div className="row" style={{ justifyContent: 'flex-end', marginTop: 6 }}>
          <button type="submit" className="btn btn-primary" disabled={busy || !username.trim() || password.length < 8}>
            <Plus size={15} /> {busy ? 'Creating…' : 'Create Facilitator'}
          </button>
        </div>
      </form>

      <div className="card">
        <h2 style={{ marginBottom: 12 }}>Active Facilitators ({facilitators.length})</h2>
        {facilitators.length === 0 ? (
          <div className="empty-state" style={{ padding: '24px 12px' }}>
            <Users size={30} />
            <h3>No facilitator accounts yet</h3>
            <p className="muted" style={{ marginBottom: 0 }}>Create an account above to delegate Manual Tally &amp; Contestant management.</p>
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Username</th>
                  <th>Name</th>
                  <th>Created</th>
                  <th style={{ width: 64 }} />
                </tr>
              </thead>
              <tbody>
                {facilitators.map((f) => (
                  <tr key={f.id}>
                    <td className="mono" style={{ fontWeight: 600 }}>{f.username}</td>
                    <td>{f.name || <span className="subtle">—</span>}</td>
                    <td className="subtle">{new Date(f.createdAt).toLocaleDateString()}</td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        disabled={busy}
                        onClick={() => setDeleteTarget(f)}
                        aria-label={`Delete facilitator ${f.username}`}
                      >
                        <Trash2 size={14} />
                      </button>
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
        title={`Remove facilitator "${deleteTarget?.username}"?`}
        message="This immediately revokes their access and signs them out of any active sessions."
        confirmLabel="Remove Facilitator"
        danger
        busy={busy}
        onConfirm={onDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
