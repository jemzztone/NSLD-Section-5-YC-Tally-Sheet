import { useState } from 'react';
import { Plus, Save, Trash2, Flag, Building2, Eye, EyeOff, Gamepad2 } from 'lucide-react';
import { Alert } from './Alert.jsx';
import { ConfirmModal } from './ConfirmModal.jsx';
import { api } from '../api.js';

function ManualEventCard({ event, teams, canManageEvents, onUpdated, onDeleted }) {
  const scopeTeams = teams.filter((t) => t.scope === event.scope);
  const [drafts, setDrafts] = useState(() => {
    const initial = {};
    for (const t of scopeTeams) {
      const existing = event.scores?.[t.id];
      initial[t.id] = existing ? String(existing.points) : '';
    }
    return initial;
  });
  const [saving, setSaving] = useState(false);
  const [toggling, setToggling] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const getDraft = (teamId) => (
    drafts[teamId] !== undefined
      ? drafts[teamId]
      : (event.scores?.[teamId] ? String(event.scores[teamId].points) : '')
  );

  const updateDraft = (teamId, value) => {
    setDrafts((prev) => ({ ...prev, [teamId]: value }));
    if (msg) setMsg(null);
  };

  // Automatically compute rank from entered points (highest points = #1, ties share rank).
  const autoRanks = (() => {
    const scored = [];
    for (const t of scopeTeams) {
      const raw = String(getDraft(t.id)).trim();
      if (raw === '') continue;
      const num = Number(raw);
      if (Number.isFinite(num) && num >= 0) {
        scored.push({ teamId: t.id, pts: num });
      }
    }
    scored.sort((a, b) => b.pts - a.pts);
    const map = new Map();
    for (let i = 0; i < scored.length; i++) {
      if (i > 0 && scored[i].pts === scored[i - 1].pts) {
        map.set(scored[i].teamId, map.get(scored[i - 1].teamId));
      } else {
        map.set(scored[i].teamId, i + 1);
      }
    }
    return map;
  })();

  const onSaveScores = async (e) => {
    e.preventDefault();
    setSaving(true);
    setErr(null);
    setMsg(null);
    try {
      const scores = scopeTeams.map((t) => {
        const raw = String(getDraft(t.id)).trim();
        if (raw === '') {
          return { teamId: t.id, points: null, rankLabel: '' };
        }
        const num = Number(raw);
        if (!Number.isFinite(num) || num < 0) {
          throw new Error(`Invalid points for ${t.name}. Enter a number 0 or greater.`);
        }
        return { teamId: t.id, points: num, rankLabel: '' };
      });
      const updated = await api.put(`/manual-tally/${event.id}/scores`, { scores });
      onUpdated(updated);
      setMsg('Points saved and General Tally updated.');
    } catch (e2) {
      setErr(e2.message || 'Failed to save points');
    } finally {
      setSaving(false);
    }
  };

  const onTogglePublish = async () => {
    setToggling(true);
    setErr(null);
    setMsg(null);
    try {
      const updated = await api.patch(`/manual-tally/${event.id}`, { published: !event.published });
      onUpdated(updated);
      setMsg(updated.published ? 'Now visible on General Tally.' : 'Hidden from General Tally.');
    } catch (e2) {
      setErr(e2.message || 'Failed to update visibility');
    } finally {
      setToggling(false);
    }
  };

  const onConfirmDelete = async () => {
    setDeleting(true);
    setErr(null);
    try {
      await api.del(`/manual-tally/${event.id}`);
      onDeleted(event.id);
    } catch (e2) {
      setErr(e2.message || 'Failed to delete event');
      setDeleting(false);
      setConfirmDelete(false);
    }
  };

  return (
    <form className="card stack" onSubmit={onSaveScores}>
      <div className="row-between" style={{ gap: 10 }}>
        <div>
          <div className="row" style={{ gap: 8, marginBottom: 4 }}>
            <strong style={{ fontSize: 16 }}>{event.name}</strong>
            <span className="badge badge-draft">
              {event.scope === 'church' ? <Building2 size={12} /> : <Flag size={12} />}
              {event.scope === 'church' ? 'Per Local Church' : 'Per Team'}
            </span>
            <span className={`badge ${event.published ? 'badge-published' : 'badge-closed'}`}>
              {event.published ? 'Published' : 'Hidden'}
            </span>
          </div>
          <p className="subtle" style={{ margin: 0 }}>
            Manual points entry (no judges). Leave points blank if a {event.scope === 'church' ? 'church' : 'team'} did not earn points.
          </p>
        </div>
        <div className="row" style={{ gap: 6 }}>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={toggling}
            onClick={onTogglePublish}
          >
            {event.published ? <EyeOff size={14} /> : <Eye size={14} />}
            {event.published ? 'Hide' : 'Publish'}
          </button>
          {canManageEvents && (
            <button
              type="button"
              className="btn btn-danger-outline btn-sm"
              onClick={() => setConfirmDelete(true)}
              aria-label={`Delete ${event.name}`}
            >
              <Trash2 size={14} />
            </button>
          )}
        </div>
      </div>

      {err && <Alert type="error">{err}</Alert>}
      {msg && <Alert type="success">{msg}</Alert>}

      {scopeTeams.length === 0 ? (
        <p className="muted" style={{ marginBottom: 0 }}>
          No {event.scope === 'church' ? 'Local Churches' : 'Teams'} registered yet. Add them in the &ldquo;Teams &amp; Local Churches&rdquo; tab first.
        </p>
      ) : (
        <>
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th style={{ width: 72 }}>Rank</th>
                  <th>{event.scope === 'church' ? 'Local Church' : 'Team'}</th>
                  <th style={{ width: 160 }}>Points</th>
                </tr>
              </thead>
              <tbody>
                {scopeTeams.map((t) => {
                  const rank = autoRanks.get(t.id);
                  return (
                    <tr key={t.id}>
                      <td className="mono" style={{ fontWeight: 700, color: rank ? 'var(--accent)' : 'var(--text-subtle)' }}>
                        {rank ? `#${rank}` : '—'}
                      </td>
                      <td style={{ fontWeight: 500 }}>{t.name}</td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className="input mono"
                          style={{ minHeight: 34, padding: '5px 8px' }}
                          placeholder="—"
                          value={getDraft(t.id)}
                          onChange={(e) => updateDraft(t.id, e.target.value)}
                          aria-label={`Points for ${t.name} in ${event.name}`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              <Save size={14} /> {saving ? 'Saving…' : 'Save Points'}
            </button>
          </div>
        </>
      )}

      <ConfirmModal
        open={confirmDelete}
        title="Delete manual tally event?"
        message={`Permanently delete "${event.name}" and remove its points from the General Tally Sheet?`}
        confirmLabel="Delete Event"
        danger
        busy={deleting}
        onConfirm={onConfirmDelete}
        onCancel={() => setConfirmDelete(false)}
      />
    </form>
  );
}

export function ManualTallySection({ events, teams, onEventsChange, canManageEvents = true }) {
  const [name, setName] = useState('');
  const [scope, setScope] = useState('team');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState(null);

  const onCreate = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    setCreating(true);
    setError(null);
    try {
      const created = await api.post('/manual-tally', { name: trimmed, scope, published: true });
      onEventsChange((prev) => [...prev, created]);
      setName('');
    } catch (err) {
      setError(err.message || 'Failed to add manual event');
    } finally {
      setCreating(false);
    }
  };

  const handleUpdated = (updated) => {
    onEventsChange((prev) => prev.map((ev) => (ev.id === updated.id ? updated : ev)));
  };

  const handleDeleted = (id) => {
    onEventsChange((prev) => prev.filter((ev) => ev.id !== id));
  };

  return (
    <div className="stack">
      {canManageEvents && (
        <form className="card" onSubmit={onCreate}>
          <h2 style={{ marginBottom: 4 }}>Add Non-Judged Event (Ball Games, Board Games, etc.)</h2>
          <p className="subtle" style={{ marginTop: 0, marginBottom: 14 }}>
            Create events with no judges and directly enter General Tally points per Team or Local Church.
          </p>

          {error && <Alert type="error">{error}</Alert>}

          <div className="grid-2" style={{ alignItems: 'end' }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label htmlFor="manual-event-name">Event Name</label>
              <input
                id="manual-event-name"
                type="text"
                className="input"
                required
                maxLength={160}
                placeholder="e.g. Basketball, Volleyball, Chess, Scrabble"
                value={name}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
              <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                <label htmlFor="manual-event-scope">Category</label>
                <select
                  id="manual-event-scope"
                  className="select"
                  value={scope}
                  onChange={(e) => setScope(e.target.value)}
                >
                  <option value="team">Per Team</option>
                  <option value="church">Per Local Church</option>
                </select>
              </div>
              <button type="submit" className="btn btn-primary" disabled={creating || !name.trim()}>
                <Plus size={15} /> {creating ? 'Adding…' : 'Add Event'}
              </button>
            </div>
          </div>
        </form>
      )}

      {events.length === 0 ? (
        <div className="card empty-state">
          <Gamepad2 size={34} />
          <h3>{canManageEvents ? 'No manual tally events yet' : 'No manual events assigned to you yet'}</h3>
          <p className="muted">
            {canManageEvents
              ? 'Add ball games, board games, or other non-judged events above to input General Tally points directly.'
              : 'Ask an Administrator to assign your Manual Tally / Games events to your facilitator account.'}
          </p>
        </div>
      ) : (
        <div className="stack">
          {events.map((ev) => (
            <ManualEventCard
              key={ev.id}
              event={ev}
              teams={teams}
              canManageEvents={canManageEvents}
              onUpdated={handleUpdated}
              onDeleted={handleDeleted}
            />
          ))}
        </div>
      )}
    </div>
  );
}
