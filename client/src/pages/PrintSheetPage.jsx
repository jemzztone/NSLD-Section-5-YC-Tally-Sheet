import { useEffect, useState } from 'react';
import { useParams, Link } from 'react-router';
import { ArrowLeft, Printer } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { api } from '../api.js';

export function PrintSheetPage() {
  const { id, judgeId } = useParams();
  const [comp, setComp] = useState(null);
  const [scoresData, setScoresData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    Promise.all([api.get(`/competitions/${id}`), api.get(`/competitions/${id}/scores`)])
      .then(([c, s]) => {
        if (!active) return;
        setComp(c);
        setScoresData(s);
      })
      .catch((e) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [id]);

  const judge = judgeId && comp ? comp.judges.find((j) => String(j.id) === String(judgeId)) : null;
  const judgeMissing = Boolean(judgeId && comp && !judge);

  const getScore = (ctId, code) => {
    if (!judge || !scoresData) return '';
    const hit = scoresData.scores.find((s) => s.judgeNumber === judge.number && s.contestantId === ctId && s.code === code);
    return hit ? hit.value : '';
  };

  return (
    <Layout>
      <div className="stack">
        <div className="row-between no-print">
          <Link to={`/admin/competitions/${id}`} className="btn btn-ghost btn-sm">
            <ArrowLeft size={15} /> Back to Competition
          </Link>
          <button type="button" className="btn btn-primary btn-sm" disabled={!comp || judgeMissing} onClick={() => window.print()}>
            <Printer size={15} /> Print Score Sheet
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}
        {judgeMissing && <Alert type="warning">Requested judge was not found in this competition.</Alert>}

        {!comp && !error && (
          <div className="card empty-state"><span className="spinner" /></div>
        )}

        {comp && !judgeMissing && (
          <div className="card">
            <div style={{ marginBottom: 16 }}>
              <div className="subtle">NSLD Section 5 – Youth Conference · Official Judging Score Sheet</div>
              <h1 style={{ marginTop: 2 }}>{comp.name}</h1>
              <div className="row subtle">
                {comp.category && <span>Category: {comp.category}</span>}
                <span>Type: {comp.entryType === 'group' ? 'Group' : 'Individual'}</span>
                <span>
                  Judge: {judge ? `Judge ${judge.number}${judge.name ? ` (${judge.name})` : ''}` : '___________________________'}
                </span>
              </div>
            </div>

            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th style={{ width: 40 }}>#</th>
                    <th>{comp.entryType === 'group' ? 'Group / Team' : 'Contestant'}</th>
                    {comp.criteria.map((cr) => (
                      <th key={cr.id} className="num">
                        {cr.name}
                        <div style={{ fontWeight: 400, textTransform: 'none' }}>
                          max {cr.maxScore}{cr.weight !== null ? ` (${cr.weight}%)` : ''}
                        </div>
                      </th>
                    ))}
                    <th className="num">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {comp.contestants.map((ct, idx) => {
                    const rowVals = comp.criteria.map((cr) => getScore(ct.id, cr.code));
                    const hasAny = rowVals.some((v) => v !== '');
                    const sum = rowVals.reduce((acc, v) => acc + (v === '' ? 0 : Number(v)), 0);
                    return (
                      <tr key={ct.id}>
                        <td>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 500 }}>{ct.name}</div>
                          {ct.affiliation && <div className="subtle">{ct.affiliation}</div>}
                        </td>
                        {rowVals.map((val, i) => (
                          <td key={comp.criteria[i].id} className="num mono">{val}</td>
                        ))}
                        <td className="num mono" style={{ fontWeight: 600 }}>{hasAny ? Number(sum.toFixed(2)) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="row-between" style={{ marginTop: 32, paddingTop: 16 }}>
              <div>
                <div style={{ borderTop: '1px solid var(--text)', width: 220, paddingTop: 4, fontSize: 13 }}>
                  Judge Signature &amp; Printed Name
                </div>
              </div>
              <div>
                <div style={{ borderTop: '1px solid var(--text)', width: 160, paddingTop: 4, fontSize: 13 }}>
                  Date / Time
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </Layout>
  );
}
