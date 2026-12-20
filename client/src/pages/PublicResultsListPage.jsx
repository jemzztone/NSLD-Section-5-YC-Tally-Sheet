import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy, ArrowLeft, ArrowRight, Flag, Building2, Printer, ListChecks } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { api } from '../api.js';

function GeneralTallyTable({ title, subtitle, entityLabel, data }) {
  if (!data || data.standings.length === 0) {
    return (
      <div className="card empty-state">
        <Trophy size={32} />
        <h3>No {entityLabel.toLowerCase()}s listed yet</h3>
        <p className="muted">
          {entityLabel} standings will appear here once the administrator configures {entityLabel.toLowerCase()}s and publishes results.
        </p>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="row-between" style={{ marginBottom: 14 }}>
        <div>
          <div className="subtle">NSLD Section 5 – Youth Conference · General Tally Sheet</div>
          <h2 style={{ marginTop: 2, marginBottom: 2 }}>{title}</h2>
          <p className="subtle" style={{ margin: 0 }}>{subtitle}</p>
        </div>
        <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => window.print()}>
          <Printer size={14} /> Print Tally Sheet
        </button>
      </div>

      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th style={{ width: 64 }}>Rank</th>
              <th>{entityLabel}</th>
              {data.competitions.map((c) => (
                <th key={c.id} className="num">
                  {c.isManual ? (
                    <span>{c.name}</span>
                  ) : (
                    <Link to={`/results/${c.id}`} style={{ color: 'inherit' }}>{c.name}</Link>
                  )}
                </th>
              ))}
              <th className="num">Total Points</th>
            </tr>
          </thead>
          <tbody>
            {data.standings.map((row) => (
              <tr key={row.teamId}>
                <td style={{ fontWeight: 700 }}>{row.rank}</td>
                <td style={{ fontWeight: 600 }}>{row.name}</td>
                {data.competitions.map((c) => {
                  const cell = row.competitionPoints?.[c.id];
                  return (
                    <td key={c.id} className="num mono">
                      {cell ? (
                        <div>
                          <strong>{cell.points}</strong>
                          {cell.ranks?.length > 0 ? (
                            <div className="subtle" style={{ fontSize: 11 }}>
                              {cell.ranks.map((rk) => `#${rk}`).join(', ')}
                            </div>
                          ) : cell.label ? (
                            <div className="subtle" style={{ fontSize: 11 }}>
                              {cell.label}
                            </div>
                          ) : null}
                        </div>
                      ) : (
                        <span className="subtle">—</span>
                      )}
                    </td>
                  );
                })}
                <td className="num mono" style={{ fontWeight: 700, fontSize: 15, color: 'var(--accent)' }}>
                  {row.totalPoints}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {data.competitions.length === 0 && (
        <p className="subtle" style={{ marginTop: 10, marginBottom: 0 }}>
          No published competitions in this category yet. Points will update automatically as competitions are finalized and published.
        </p>
      )}
    </div>
  );
}

export function PublicResultsListPage() {
  const [tab, setTab] = useState('team'); // team | church | events
  const [tally, setTally] = useState(null);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/public/general-tally'), api.get('/public/results')])
      .then(([gt, res]) => {
        if (!active) return;
        setTally(gt);
        setItems(res);
      })
      .catch((e) => { if (active) setError(e.message); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const teamEvents = items.filter((c) => c.scope !== 'church');
  const churchEvents = items.filter((c) => c.scope === 'church');

  return (
    <Layout>
      <div className="stack">
        <div className="no-print">
          <Link to="/" className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} /> Back to Home
          </Link>
        </div>
        <div>
          <h1>General Tally Sheet &amp; Results</h1>
          <p className="muted" style={{ marginBottom: 0 }}>
            Official published standings for Team Events and Local Church Competitions.
          </p>
        </div>

        <div className="tabs no-print" role="tablist" aria-label="General tally views">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'team'}
            className={`tab${tab === 'team' ? ' active' : ''}`}
            onClick={() => setTab('team')}
          >
            <Flag size={15} />
            Team Events Standing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'church'}
            className={`tab${tab === 'church' ? ' active' : ''}`}
            onClick={() => setTab('church')}
          >
            <Building2 size={15} />
            Local Church Standing
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'events'}
            className={`tab${tab === 'events' ? ' active' : ''}`}
            onClick={() => setTab('events')}
          >
            <ListChecks size={15} />
            Published Competitions ({items.length})
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {loading ? (
          <div className="card empty-state"><span className="spinner" /></div>
        ) : (
          <>
            {tab === 'team' && (
              <GeneralTallyTable
                title="Team Events – Overall Standing"
                subtitle="Combined points earned by each Team across all published Team Events."
                entityLabel="Team"
                data={tally?.team}
              />
            )}

            {tab === 'church' && (
              <GeneralTallyTable
                title="Local Church Competitions – Overall Standing"
                subtitle="Combined points earned by each Local Church across all published Local Church Competitions."
                entityLabel="Local Church"
                data={tally?.church}
              />
            )}

            {tab === 'events' && (
              items.length === 0 ? (
                <div className="card empty-state">
                  <Trophy size={32} />
                  <h3>No published results yet</h3>
                  <p className="muted">Standings will appear here once competitions are finalized and published.</p>
                </div>
              ) : (
                <div className="stack">
                  {teamEvents.length > 0 && (
                    <div className="stack-sm">
                      <h2 className="row" style={{ gap: 7 }}><Flag size={17} /> Team Events</h2>
                      <div className="grid-2">
                        {teamEvents.map((c) => (
                          <Link key={c.id} to={`/results/${c.id}`} className="card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
                            <div className="row-between" style={{ marginBottom: 6 }}>
                              <h3 style={{ margin: 0 }}>{c.name}</h3>
                              <ArrowRight size={17} style={{ color: 'var(--text-subtle)' }} />
                            </div>
                            <div className="row subtle">
                              {c.category && <span>{c.category}</span>}
                              <span>{c.entryType === 'group' ? 'Group' : 'Individual'}</span>
                              <span>Finalized {new Date(c.finalizedAt).toLocaleString()}</span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}

                  {churchEvents.length > 0 && (
                    <div className="stack-sm">
                      <h2 className="row" style={{ gap: 7 }}><Building2 size={17} /> Local Church Competitions</h2>
                      <div className="grid-2">
                        {churchEvents.map((c) => (
                          <Link key={c.id} to={`/results/${c.id}`} className="card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
                            <div className="row-between" style={{ marginBottom: 6 }}>
                              <h3 style={{ margin: 0 }}>{c.name}</h3>
                              <ArrowRight size={17} style={{ color: 'var(--text-subtle)' }} />
                            </div>
                            <div className="row subtle">
                              {c.category && <span>{c.category}</span>}
                              <span>{c.entryType === 'group' ? 'Group' : 'Individual'}</span>
                              <span>Finalized {new Date(c.finalizedAt).toLocaleString()}</span>
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )
            )}
          </>
        )}
      </div>
    </Layout>
  );
}
