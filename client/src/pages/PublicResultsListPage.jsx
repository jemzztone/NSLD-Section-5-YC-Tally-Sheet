import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy, Crown, Medal, Award, ArrowLeft, ArrowRight, Flag, Building2, Printer, ListChecks } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';

function RankPill({ rank }) {
  const cls = rank === 1
    ? 'rank-pill rank-1'
    : rank === 2
      ? 'rank-pill rank-2'
      : rank === 3
        ? 'rank-pill rank-3'
        : 'rank-pill';
  return (
    <span className={cls}>
      {rank === 1 && <Crown size={13} />}
      {rank === 2 && <Medal size={13} />}
      {rank === 3 && <Award size={13} />}
      <span>#{rank}</span>
    </span>
  );
}

function PodiumFinish({ standings, entityLabel }) {
  const hasPoints = standings.some((s) => Number(s.totalPoints) > 0);
  if (!hasPoints || standings.length === 0) return null;

  const first = standings[0] || null;
  const second = standings[1] || null;
  const third = standings[2] || null;

  // Classic podium order on desktop: 2nd (left), 1st (center), 3rd (right)
  const slots = [
    second ? { place: 2, entry: second, Icon: Medal, label: '2nd Place' } : null,
    first ? { place: 1, entry: first, Icon: Crown, label: 'Champion' } : null,
    third ? { place: 3, entry: third, Icon: Award, label: '3rd Place' } : null,
  ].filter(Boolean);

  return (
    <div className="podium-stage no-print" aria-label={`Top ${entityLabel}s Podium`}>
      {slots.map(({ place, entry, Icon, label }) => (
        <div key={entry.teamId} className={`podium-slot podium-place-${place}`}>
          <div className="podium-card">
            <div className="podium-medal" aria-hidden="true">
              <Icon size={place === 1 ? 26 : 20} />
            </div>
            <div className="podium-tag">{entry.rank === 1 ? label : `Rank #${entry.rank}`}</div>
            <div className="podium-name" title={entry.name}>{entry.name}</div>
            <div className="podium-pts mono">
              {entry.totalPoints}
              <span>pts</span>
            </div>
          </div>
          <div className="podium-pedestal">
            <span className="podium-rank-num">{entry.rank}</span>
          </div>
        </div>
      ))}
    </div>
  );
}

function GeneralTallyTable({ title, subtitle, entityLabel, data, canPrint }) {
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
    <div className="stack">
      <div className="card leaderboard-card">
        <div className="row-between" style={{ marginBottom: 18 }}>
          <div>
            <div className="subtle">NSLD Section 5 – Youth Conference · Official Leaderboard</div>
            <h2 style={{ marginTop: 2, marginBottom: 2 }}>{title}</h2>
            <p className="subtle" style={{ margin: 0 }}>{subtitle}</p>
          </div>
          {canPrint && (
            <button type="button" className="btn btn-secondary btn-sm no-print" onClick={() => window.print()}>
              <Printer size={14} /> Print Tally Sheet
            </button>
          )}
        </div>

        <PodiumFinish standings={data.standings} entityLabel={entityLabel} />

        <div className="table-wrap leaderboard-table">
          <table>
            <thead>
              <tr>
                <th style={{ width: 88 }}>Rank</th>
                <th>{entityLabel}</th>
                {data.competitions.map((c) => (
                  <th key={c.id} className="num">
                    <Link to={`/results/${c.id}`} style={{ color: 'inherit' }}>{c.name}</Link>
                  </th>
                ))}
                <th className="num" style={{ width: 130 }}>Total Points</th>
              </tr>
            </thead>
            <tbody>
              {data.standings.map((row) => (
                <tr
                  key={row.teamId}
                  className={row.totalPoints > 0 && row.rank <= 3 ? `lb-row-top lb-row-${row.rank}` : ''}
                >
                  <td>
                    <RankPill rank={row.rank} />
                  </td>
                  <td style={{ fontWeight: 700, fontSize: 15.5 }}>{row.name}</td>
                  {data.competitions.map((c) => {
                    const cell = row.competitionPoints?.[c.id];
                    return (
                      <td key={c.id} className="num mono">
                        {cell ? (
                          <strong>{cell.points}</strong>
                        ) : (
                          <span className="subtle">—</span>
                        )}
                      </td>
                    );
                  })}
                  <td className="num">
                    <span className="lb-total-pill mono">{row.totalPoints}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {data.competitions.length === 0 && (
          <p className="subtle" style={{ marginTop: 12, marginBottom: 0 }}>
            No published competitions in this category yet. Points will update automatically as competitions are finalized and published.
          </p>
        )}
      </div>
    </div>
  );
}

export function PublicResultsListPage() {
  const { session } = useAuth();
  const isAdmin = session.role === 'admin';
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
                canPrint={isAdmin}
              />
            )}

            {tab === 'church' && (
              <GeneralTallyTable
                title="Local Church Competitions – Overall Standing"
                subtitle="Combined points earned by each Local Church across all published Local Church Competitions."
                entityLabel="Local Church"
                data={tally?.church}
                canPrint={isAdmin}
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
                              <span>{c.isManual ? 'Manual Points' : (c.entryType === 'group' ? 'Group' : 'Individual')}</span>
                              <span>{c.isManual ? 'Updated' : 'Finalized'} {new Date(c.finalizedAt).toLocaleString()}</span>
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
                              <span>{c.isManual ? 'Manual Points' : (c.entryType === 'group' ? 'Group' : 'Individual')}</span>
                              <span>{c.isManual ? 'Updated' : 'Finalized'} {new Date(c.finalizedAt).toLocaleString()}</span>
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
