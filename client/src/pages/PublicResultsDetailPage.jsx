import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router';
import { ArrowLeft, Printer, Trophy } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';

export function PublicResultsDetailPage() {
  const { id } = useParams();
  const { session } = useAuth();
  const isAdmin = session.role === 'admin';
  const [state, setState] = useState({ loadedId: null, data: null, error: null });

  useEffect(() => {
    let active = true;
    api.get(`/public/results/${id}`)
      .then((res) => { if (active) setState({ loadedId: id, data: res, error: null }); })
      .catch((e) => { if (active) setState({ loadedId: id, data: null, error: e.message }); });
    return () => { active = false; };
  }, [id]);

  const loading = state.loadedId !== id;
  const data = loading ? null : state.data;
  const error = loading ? null : state.error;

  return (
    <Layout>
      <div className="stack">
        <div className="row-between no-print">
          <Link to="/results" className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} /> All Published Results
          </Link>
          {isAdmin && data && (
            <button type="button" className="btn btn-secondary btn-sm" onClick={() => window.print()}>
              <Printer size={15} /> Print Report
            </button>
          )}
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {loading ? (
          <div className="card empty-state"><span className="spinner" /></div>
        ) : data ? (
          <div className="card">
            <div className="row-between" style={{ marginBottom: 16 }}>
              <div>
                <div className="subtle">NSLD Section 5 – Youth Conference · Official Results</div>
                <h1 style={{ marginTop: 2 }}>{data.competition.name}</h1>
                <div className="row subtle">
                  {data.competition.category && <span>{data.competition.category}</span>}
                  <span>{data.isManual ? 'Manual Points' : (data.competition.entryType === 'group' ? 'Group' : 'Individual')}</span>
                  <span>{data.isManual ? 'Updated' : 'Finalized'} {new Date(data.finalizedAt).toLocaleString()}</span>
                </div>
              </div>
              <Trophy size={28} style={{ color: 'var(--success)' }} className="no-print" />
            </div>

            {data.competition.description && <p className="muted">{data.competition.description}</p>}

            {data.rows.length === 0 ? (
              <p className="muted" style={{ marginBottom: 0 }}>
                No scores have been recorded for this event yet.
              </p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th style={{ width: 72 }}>Rank</th>
                      <th>
                        {data.isManual
                          ? (data.competition.scope === 'church' ? 'Local Church' : 'Team')
                          : (data.competition.entryType === 'group' ? 'Group / Team' : 'Contestant')}
                      </th>
                      {!data.isManual && (
                        <th>{data.competition.scope === 'church' ? 'Local Church' : 'Team / Affiliation'}</th>
                      )}
                      <th className="num">{data.isManual ? 'Points' : 'Final Score'}</th>
                      {!data.isManual && Object.keys(data.rankPoints || {}).length > 0 && <th className="num">Tally Pts</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {data.rows.map((r, i) => (
                      <tr key={i}>
                        <td style={{ fontWeight: 700 }}>
                          {r.rank ?? '—'}
                          {r.tieBreakApplied && <span className="subtle" style={{ marginLeft: 4 }} title="Tie broken by configured priority criteria">*</span>}
                        </td>
                        <td style={{ fontWeight: 500 }}>{r.name}</td>
                        {!data.isManual && <td className="muted">{r.teamName || r.affiliation || '—'}</td>}
                        <td className="num mono" style={{ fontWeight: 600, color: data.isManual ? 'var(--accent)' : undefined }}>
                          {r.displayScore !== null
                            ? (data.isManual ? r.displayScore : r.displayScore.toFixed(data.decimalPlaces))
                            : '—'}
                        </td>
                        {!data.isManual && Object.keys(data.rankPoints || {}).length > 0 && (
                          <td className="num mono" style={{ fontWeight: 600, color: 'var(--accent)' }}>
                            {r.earnedPoints !== null && r.earnedPoints !== undefined ? r.earnedPoints : '—'}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {data.rows.some((r) => r.tieBreakApplied) && (
              <p className="subtle" style={{ marginTop: 10 }}>
                * Tie broken using configured criteria priority: {data.tieBreakCriteria.map((c) => c.name).join(' → ')}.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </Layout>
  );
}
