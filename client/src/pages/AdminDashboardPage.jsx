import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus, ClipboardList, ArrowRight, Users, Scale, UserCheck, Flag, Building2, Trash2, Gamepad2 } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { StatusBadge, LockedBadge } from '../components/StatusBadge.jsx';
import { Alert } from '../components/Alert.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { ManualTallySection } from '../components/ManualTallySection.jsx';
import { FacilitatorsSection } from '../components/FacilitatorsSection.jsx';
import { api } from '../api.js';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [section, setSection] = useState('competitions'); // competitions | manual | delegations | facilitators
  const [competitions, setCompetitions] = useState([]);
  const [manualEvents, setManualEvents] = useState([]);
  const [facilitators, setFacilitators] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: '', scope: 'team', entryType: 'group', description: '' });
  const [creating, setCreating] = useState(false);

  const [newTeamName, setNewTeamName] = useState('');
  const [newChurchName, setNewChurchName] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [deleteTeamTarget, setDeleteTeamTarget] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/competitions'), api.get('/teams'), api.get('/manual-tally'), api.get('/facilitators')])
      .then(([comps, tms, manuals, facs]) => {
        if (!active) return;
        setCompetitions(comps);
        setTeams(tms);
        setManualEvents(manuals);
        setFacilitators(facs);
      })
      .catch((e) => { if (active) setError(e.message || 'Failed to load data'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const onCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await api.post('/competitions', {
        ...form,
        category: form.scope === 'church' ? 'Per Local Church' : 'Per Team',
      });
      navigate(`/admin/competitions/${created.id}`);
    } catch (err) {
      setError(err.message || 'Failed to create competition');
      setCreating(false);
    }
  };

  const addDelegation = async (scope, name, clear) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    setTeamBusy(true);
    setError(null);
    try {
      const created = await api.post('/teams', { name: trimmed, scope });
      setTeams((prev) => [...prev, created].sort((a, b) => a.name.localeCompare(b.name)));
      clear('');
    } catch (err) {
      setError(err.message);
    } finally {
      setTeamBusy(false);
    }
  };

  const deleteDelegation = async () => {
    if (!deleteTeamTarget) return;
    setTeamBusy(true);
    setError(null);
    try {
      await api.del(`/teams/${deleteTeamTarget.id}`);
      setTeams((prev) => prev.filter((t) => t.id !== deleteTeamTarget.id));
      setDeleteTeamTarget(null);
    } catch (err) {
      setError(err.message);
      setDeleteTeamTarget(null);
    } finally {
      setTeamBusy(false);
    }
  };

  const teamList = teams.filter((t) => t.scope === 'team');
  const churchList = teams.filter((t) => t.scope === 'church');

  return (
    <Layout>
      <div className="stack">
        <div className="row-between">
          <div>
            <h1>Admin Dashboard</h1>
            <p className="muted" style={{ marginBottom: 0 }}>
              Manage competitions, teams, and local churches for the NSLD Section 5 Youth Conference.
            </p>
          </div>
          {section === 'competitions' && (
            <button type="button" className="btn btn-primary" onClick={() => setShowNew((v) => !v)}>
              <Plus size={16} />
              New Competition
            </button>
          )}
        </div>

        <div className="tabs" role="tablist" aria-label="Admin sections">
          <button
            type="button"
            role="tab"
            aria-selected={section === 'competitions'}
            className={`tab${section === 'competitions' ? ' active' : ''}`}
            onClick={() => setSection('competitions')}
          >
            <ClipboardList size={15} />
            Competitions ({competitions.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'manual'}
            className={`tab${section === 'manual' ? ' active' : ''}`}
            onClick={() => setSection('manual')}
          >
            <Gamepad2 size={15} />
            Manual Tally / Games ({manualEvents.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'delegations'}
            className={`tab${section === 'delegations' ? ' active' : ''}`}
            onClick={() => setSection('delegations')}
          >
            <Flag size={15} />
            Teams &amp; Local Churches ({teams.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={section === 'facilitators'}
            className={`tab${section === 'facilitators' ? ' active' : ''}`}
            onClick={() => setSection('facilitators')}
          >
            <Users size={15} />
            Facilitators ({facilitators.length})
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {section === 'competitions' && (
          <>
            {showNew && (
              <form className="card" onSubmit={onCreate}>
                <h2 style={{ marginBottom: 14 }}>Create Competition</h2>
                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="comp-name">Competition Name</label>
                    <input
                      id="comp-name"
                      type="text"
                      className="input"
                      required
                      maxLength={160}
                      value={form.name}
                      onChange={(e) => setForm({ ...form, name: e.target.value })}
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="comp-scope">Category</label>
                    <select
                      id="comp-scope"
                      className="select"
                      value={form.scope}
                      onChange={(e) => setForm({ ...form, scope: e.target.value })}
                    >
                      <option value="team">Per Team</option>
                      <option value="church">Per Local Church</option>
                    </select>
                  </div>
                </div>

                <div className="grid-2">
                  <div className="field">
                    <label htmlFor="comp-type">Entry Type</label>
                    <select
                      id="comp-type"
                      className="select"
                      value={form.entryType}
                      onChange={(e) => setForm({ ...form, entryType: e.target.value })}
                    >
                      <option value="individual">Individual Contestants</option>
                      <option value="group">Groups / Teams</option>
                    </select>
                  </div>
                  <div className="field">
                    <label htmlFor="comp-desc">Description (optional)</label>
                    <input
                      id="comp-desc"
                      type="text"
                      className="input"
                      maxLength={2000}
                      value={form.description}
                      onChange={(e) => setForm({ ...form, description: e.target.value })}
                    />
                  </div>
                </div>

                <div className="row" style={{ justifyContent: 'flex-end', marginTop: 8 }}>
                  <button type="button" className="btn btn-secondary" onClick={() => setShowNew(false)}>Cancel</button>
                  <button type="submit" className="btn btn-primary" disabled={creating}>
                    {creating ? 'Creating…' : 'Create & Configure'}
                  </button>
                </div>
              </form>
            )}

            {loading ? (
              <div className="card empty-state"><span className="spinner" /></div>
            ) : competitions.length === 0 ? (
              <div className="card empty-state">
                <ClipboardList size={34} />
                <h3>No competitions yet</h3>
                <p className="muted">Click &ldquo;New Competition&rdquo; to manually add and configure your first competition.</p>
              </div>
            ) : (
              <div className="stack-sm">
                {competitions.map((c) => (
                  <Link
                    key={c.id}
                    to={`/admin/competitions/${c.id}`}
                    className="card card-compact"
                    style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}
                  >
                    <div className="row-between">
                      <div>
                        <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                          <strong style={{ fontSize: 16 }}>{c.name}</strong>
                          <span className="badge badge-draft">
                            {c.scope === 'church' ? <Building2 size={12} /> : <Flag size={12} />}
                            {c.scope === 'church' ? 'Per Local Church' : 'Per Team'}
                          </span>
                          <StatusBadge status={c.status} />
                          {c.configLocked && <LockedBadge />}
                        </div>
                        <div className="row subtle" style={{ gap: 14 }}>
                          <span>{c.entryType === 'group' ? 'Group' : 'Individual'}</span>
                          <span className="row" style={{ gap: 4 }}>
                            <Scale size={13} /> {c.criteriaCount} criteria
                          </span>
                          <span className="row" style={{ gap: 4 }}>
                            <UserCheck size={13} /> {c.submittedCount}/{c.judgeCount} judges submitted
                          </span>
                          <span className="row" style={{ gap: 4 }}>
                            <Users size={13} /> {c.contestantCount} {c.entryType === 'group' ? 'groups' : 'contestants'}
                          </span>
                        </div>
                      </div>
                      <ArrowRight size={18} style={{ color: 'var(--text-subtle)' }} />
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </>
        )}

        {section === 'manual' && (
          loading ? (
            <div className="card empty-state"><span className="spinner" /></div>
          ) : (
            <ManualTallySection
              events={manualEvents}
              teams={teams}
              onEventsChange={setManualEvents}
            />
          )
        )}

        {section === 'delegations' && (
          loading ? (
            <div className="card empty-state"><span className="spinner" /></div>
          ) : (
            <div className="grid-2">
            {/* Teams (for Team Events) */}
            <div className="card stack">
              <div>
                <h2 className="row" style={{ gap: 7 }}><Flag size={17} /> Teams (Team Events)</h2>
                <p className="subtle" style={{ margin: 0 }}>
                  Master list of Teams for the Team Events General Tally Sheet.
                </p>
              </div>

              <form
                className="row"
                onSubmit={(e) => { e.preventDefault(); addDelegation('team', newTeamName, setNewTeamName); }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Enter Team name"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  aria-label="New team name"
                />
                <button type="submit" className="btn btn-primary" disabled={teamBusy || !newTeamName.trim()}>
                  <Plus size={15} /> Add Team
                </button>
              </form>

              {teamList.length === 0 ? (
                <p className="muted" style={{ marginBottom: 0 }}>No teams added yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <tbody>
                      {teamList.map((t) => (
                        <tr key={t.id}>
                          <td style={{ fontWeight: 500 }}>{t.name}</td>
                          <td style={{ width: 48, textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={teamBusy}
                              onClick={() => setDeleteTeamTarget(t)}
                              aria-label={`Remove ${t.name}`}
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

            {/* Local Churches (for Local Church Competitions) */}
            <div className="card stack">
              <div>
                <h2 className="row" style={{ gap: 7 }}><Building2 size={17} /> Local Churches</h2>
                <p className="subtle" style={{ margin: 0 }}>
                  Master list of Local Churches for the Local Church General Tally Sheet.
                </p>
              </div>

              <form
                className="row"
                onSubmit={(e) => { e.preventDefault(); addDelegation('church', newChurchName, setNewChurchName); }}
              >
                <input
                  type="text"
                  className="input"
                  style={{ flex: 1 }}
                  placeholder="Enter Local Church name"
                  value={newChurchName}
                  onChange={(e) => setNewChurchName(e.target.value)}
                  aria-label="New local church name"
                />
                <button type="submit" className="btn btn-primary" disabled={teamBusy || !newChurchName.trim()}>
                  <Plus size={15} /> Add Church
                </button>
              </form>

              {churchList.length === 0 ? (
                <p className="muted" style={{ marginBottom: 0 }}>No local churches added yet.</p>
              ) : (
                <div className="table-wrap">
                  <table>
                    <tbody>
                      {churchList.map((c) => (
                        <tr key={c.id}>
                          <td style={{ fontWeight: 500 }}>{c.name}</td>
                          <td style={{ width: 48, textAlign: 'right' }}>
                            <button
                              type="button"
                              className="btn btn-ghost btn-sm"
                              disabled={teamBusy}
                              onClick={() => setDeleteTeamTarget(c)}
                              aria-label={`Remove ${c.name}`}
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
          </div>
          )
        )}

        {section === 'facilitators' && (
          loading ? (
            <div className="card empty-state"><span className="spinner" /></div>
          ) : (
            <FacilitatorsSection
              facilitators={facilitators}
              competitions={competitions}
              manualEvents={manualEvents}
              onFacilitatorsChange={setFacilitators}
            />
          )
        )}

        <ConfirmModal
          open={Boolean(deleteTeamTarget)}
          title={`Delete "${deleteTeamTarget?.name}"?`}
          message={`Removing this ${deleteTeamTarget?.scope === 'church' ? 'Local Church' : 'Team'} permanently deletes its manual tally points and unlinks any contestants assigned to it.`}
          confirmLabel="Delete Permanently"
          danger
          busy={teamBusy}
          onConfirm={deleteDelegation}
          onCancel={() => setDeleteTeamTarget(null)}
        />
      </div>
    </Layout>
  );
}
