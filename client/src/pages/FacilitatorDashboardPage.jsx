import { useEffect, useState } from 'react';
import { Gamepad2, Users, Flag, Building2, Plus, Trash2 } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { ConfirmModal } from '../components/ConfirmModal.jsx';
import { StatusBadge } from '../components/StatusBadge.jsx';
import { ManualTallySection } from '../components/ManualTallySection.jsx';
import { ContestantsTab } from './competition/ContestantsTab.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';

export function FacilitatorDashboardPage() {
  const { session } = useAuth();
  const [section, setSection] = useState('manual'); // manual | contestants | delegations
  const [competitions, setCompetitions] = useState([]);
  const [selectedCompId, setSelectedCompId] = useState('');
  const [selectedComp, setSelectedComp] = useState(null);
  const [loadingComp, setLoadingComp] = useState(false);

  const [manualEvents, setManualEvents] = useState([]);
  const [teams, setTeams] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const [newTeamName, setNewTeamName] = useState('');
  const [newChurchName, setNewChurchName] = useState('');
  const [teamBusy, setTeamBusy] = useState(false);
  const [deleteTeamTarget, setDeleteTeamTarget] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/competitions'), api.get('/teams'), api.get('/manual-tally')])
      .then(([comps, tms, manuals]) => {
        if (!active) return;
        setCompetitions(comps);
        setTeams(tms);
        setManualEvents(manuals);
        if (comps.length > 0) setSelectedCompId(String(comps[0].id));
      })
      .catch((e) => { if (active) setError(e.message || 'Failed to load data'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!selectedCompId) return;
    let active = true;
    api.get(`/competitions/${selectedCompId}`)
      .then((c) => { if (active) { setSelectedComp(c); setLoadingComp(false); } })
      .catch((e) => { if (active) { setError(e.message); setLoadingComp(false); } });
    return () => { active = false; };
  }, [selectedCompId]);

  const selectCompetition = (nextId) => {
    setSelectedCompId(nextId);
    setSelectedComp(null);
    if (nextId) setLoadingComp(true);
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
        <div>
          <h1>Facilitator Dashboard</h1>
          <p className="muted" style={{ marginBottom: 0 }}>
            Signed in as <strong>{session.name || session.username}</strong> · Manage Manual Tally / Games, Contestants, and Teams / Local Churches.
          </p>
        </div>

        <div className="tabs" role="tablist" aria-label="Facilitator sections">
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
            aria-selected={section === 'contestants'}
            className={`tab${section === 'contestants' ? ' active' : ''}`}
            onClick={() => setSection('contestants')}
          >
            <Users size={15} />
            Contestants ({competitions.length} events)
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
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {loading ? (
          <div className="card empty-state"><span className="spinner" /></div>
        ) : (
          <>
            {section === 'manual' && (
              <ManualTallySection
                events={manualEvents}
                teams={teams}
                onEventsChange={setManualEvents}
                canManageEvents={false}
              />
            )}

            {section === 'contestants' && (
              competitions.length === 0 ? (
                <div className="card empty-state">
                  <Users size={34} />
                  <h3>No competitions assigned to you yet</h3>
                  <p className="muted">Ask an Administrator to assign your competitions to your facilitator account.</p>
                </div>
              ) : (
                <div className="stack">
                  <div className="card">
                    <div className="row-between" style={{ gap: 12 }}>
                      <div className="field" style={{ flex: 1, marginBottom: 0 }}>
                        <label htmlFor="fac-comp-select">Select Competition to Manage Contestants</label>
                        <select
                          id="fac-comp-select"
                          className="select"
                          value={selectedCompId}
                          onChange={(e) => selectCompetition(e.target.value)}
                        >
                          {competitions.map((c) => (
                            <option key={c.id} value={String(c.id)}>
                              {c.name} ({c.scope === 'church' ? 'Per Local Church' : 'Per Team'} · {c.status})
                            </option>
                          ))}
                        </select>
                      </div>
                      {selectedComp && <StatusBadge status={selectedComp.status} />}
                    </div>
                  </div>

                  {loadingComp ? (
                    <div className="card empty-state"><span className="spinner" /></div>
                  ) : selectedComp ? (
                    <ContestantsTab
                      key={selectedComp.id}
                      comp={selectedComp}
                      onUpdate={(updated) => {
                        setSelectedComp(updated);
                        setCompetitions((prev) => prev.map((c) => (
                          c.id === updated.id ? { ...c, contestantCount: updated.contestants.length } : c
                        )));
                      }}
                    />
                  ) : null}
                </div>
              )
            )}

            {section === 'delegations' && (
              <div className="grid-2">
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
            )}
          </>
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
