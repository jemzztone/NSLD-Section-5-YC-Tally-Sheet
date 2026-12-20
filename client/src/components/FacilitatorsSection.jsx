import { useState } from 'react';
import { Plus, Trash2, Users, Save, Check, Gamepad2, ClipboardList } from 'lucide-react';
import { Alert } from './Alert.jsx';
import { ConfirmModal } from './ConfirmModal.jsx';
import { api } from '../api.js';

function AssignmentChips({ label, Icon, items, selectedIds, onToggle, emptyText }) {
  return (
    <div>
      <div className="row subtle" style={{ gap: 5, marginBottom: 6, fontWeight: 600 }}>
        <Icon size={13} />
        <span>{label}</span>
      </div>
      {items.length === 0 ? (
        <span className="subtle">{emptyText}</span>
      ) : (
        <div className="op-grid" style={{ gap: 6 }}>
          {items.map((item) => {
            const active = selectedIds.includes(item.id);
            return (
              <button
                key={item.id}
                type="button"
                className={`btn btn-sm ${active ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => onToggle(item.id)}
              >
                {active && <Check size={13} />}
                <span>{item.name}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

function FacilitatorCard({ facilitator, competitions, manualEvents, onUpdated, onRequestDelete }) {
  const [compIds, setCompIds] = useState(facilitator.competitionIds || []);
  const [manualIds, setManualIds] = useState(facilitator.manualEventIds || []);
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  const toggleId = (setter, id) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
    if (msg) setMsg(null);
  };

  const onSaveAssignments = async () => {
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const updated = await api.put(`/facilitators/${facilitator.id}/assignments`, {
        competitionIds: compIds,
        manualEventIds: manualIds,
      });
      onUpdated(updated);
      setMsg('Assigned events saved.');
    } catch (e) {
      setErr(e.message || 'Failed to save assignments');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="card stack">
      <div className="row-between" style={{ gap: 10 }}>
        <div>
          <div className="row" style={{ gap: 8 }}>
            <strong className="mono" style={{ fontSize: 15.5 }}>{facilitator.username}</strong>
            {facilitator.name && <span className="muted">· {facilitator.name}</span>}
          </div>
          <div className="subtle">
            {manualIds.length} manual event{manualIds.length === 1 ? '' : 's'} · {compIds.length} competition{compIds.length === 1 ? '' : 's'} assigned
          </div>
        </div>
        <button
          type="button"
          className="btn btn-danger-outline btn-sm"
          onClick={() => onRequestDelete(facilitator)}
          aria-label={`Delete facilitator ${facilitator.username}`}
        >
          <Trash2 size={14} /> Remove
        </button>
      </div>

      {err && <Alert type="error">{err}</Alert>}
      {msg && <Alert type="success">{msg}</Alert>}

      <AssignmentChips
        label="Assigned Manual Tally / Games (points input)"
        Icon={Gamepad2}
        items={manualEvents}
        selectedIds={manualIds}
        onToggle={(id) => toggleId(setManualIds, id)}
        emptyText="No manual tally events created yet."
      />

      <AssignmentChips
        label="Assigned Competitions (contestant management)"
        Icon={ClipboardList}
        items={competitions}
        selectedIds={compIds}
        onToggle={(id) => toggleId(setCompIds, id)}
        emptyText="No competitions created yet."
      />

      <div className="row" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-primary btn-sm" disabled={saving} onClick={onSaveAssignments}>
          <Save size={14} /> {saving ? 'Saving…' : 'Save Assignments'}
        </button>
      </div>
    </div>
  );
}

export function FacilitatorsSection({ facilitators, competitions, manualEvents, onFacilitatorsChange }) {
  const [username, setUsername] = useState('');
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [newCompIds, setNewCompIds] = useState([]);
  const [newManualIds, setNewManualIds] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [msg, setMsg] = useState(null);
  const [deleteTarget, setDeleteTarget] = useState(null);

  const toggleNew = (setter, id) => {
    setter((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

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
        competitionIds: newCompIds,
        manualEventIds: newManualIds,
      });
      onFacilitatorsChange((prev) => [created, ...prev]);
      setUsername('');
      setName('');
      setPassword('');
      setNewCompIds([]);
      setNewManualIds([]);
      setMsg(`Facilitator "${created.username}" created. They can sign in via Sign In → Facilitator.`);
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

  const handleUpdated = (updated) => {
    onFacilitatorsChange((prev) => prev.map((f) => (f.id === updated.id ? updated : f)));
  };

  return (
    <div className="stack">
      <form className="card stack" onSubmit={onCreate}>
        <div>
          <h2 style={{ marginBottom: 4 }}>Add Facilitator Account</h2>
          <p className="subtle" style={{ margin: 0 }}>
            Assign specific Manual Tally / Games events or Competitions below. Facilitators can only modify events explicitly assigned to them.
          </p>
        </div>

        {error && <Alert type="error">{error}</Alert>}
        {msg && <Alert type="success">{msg}</Alert>}

        <div className="grid-3">
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="fac-new-user">Username</label>
            <input
              id="fac-new-user"
              type="text"
              className="input"
              required
              minLength={3}
              maxLength={60}
              placeholder="e.g. basketball_fac"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="fac-new-name">Display Name (optional)</label>
            <input
              id="fac-new-name"
              type="text"
              className="input"
              maxLength={120}
              placeholder="e.g. Basketball Committee"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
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

        <AssignmentChips
          label="Assign Manual Tally / Games (optional)"
          Icon={Gamepad2}
          items={manualEvents}
          selectedIds={newManualIds}
          onToggle={(id) => toggleNew(setNewManualIds, id)}
          emptyText="No manual tally events created yet."
        />

        <AssignmentChips
          label="Assign Competitions for Contestants (optional)"
          Icon={ClipboardList}
          items={competitions}
          selectedIds={newCompIds}
          onToggle={(id) => toggleNew(setNewCompIds, id)}
          emptyText="No competitions created yet."
        />

        <div className="row" style={{ justifyContent: 'flex-end' }}>
          <button type="submit" className="btn btn-primary" disabled={busy || !username.trim() || password.length < 8}>
            <Plus size={15} /> {busy ? 'Creating…' : 'Create Facilitator'}
          </button>
        </div>
      </form>

      {facilitators.length === 0 ? (
        <div className="card empty-state">
          <Users size={30} />
          <h3>No facilitator accounts yet</h3>
          <p className="muted" style={{ marginBottom: 0 }}>Create an account above and assign specific events to them.</p>
        </div>
      ) : (
        <div className="stack">
          {facilitators.map((f) => (
            <FacilitatorCard
              key={f.id}
              facilitator={f}
              competitions={competitions}
              manualEvents={manualEvents}
              onUpdated={handleUpdated}
              onRequestDelete={setDeleteTarget}
            />
          ))}
        </div>
      )}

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
