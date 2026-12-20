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
          <div className="row" style={{ gap: 10 }}>
            <span className="subtle">Paper: Long (8.5&Prime; &times; 13&Prime;) Landscape</span>
            <button type="button" className="btn btn-primary btn-sm" disabled={!comp || judgeMissing} onClick={() => window.print()}>
              <Printer size={15} /> Print Score Sheet
            </button>
          </div>
        </div>

        {error && <Alert type="error">{error}</Alert>}
        {judgeMissing && <Alert type="warning">Requested judge was not found in this competition.</Alert>}

        {!comp && !error && (
          <div className="card empty-state"><span className="spinner" /></div>
        )}

        {comp && !judgeMissing && (
          <div className="card print-sheet-card">
            <div className="print-sheet-header">
              <img src="/logo.svg" alt="NSLD Section 5 Logo" className="print-sheet-logo" />
              <div style={{ flex: 1 }}>
                <div className="subtle">NSLD Section 5 – Youth Conference · Official Judging Score Sheet</div>
                <h1 style={{ marginTop: 2, marginBottom: 4 }}>{comp.name}</h1>
                <div className="row subtle" style={{ gap: 16 }}>
                  {comp.category && <span><strong>Category:</strong> {comp.category}</span>}
                  <span><strong>Type:</strong> {comp.entryType === 'group' ? 'Group' : 'Individual'}</span>
                  <span>
                    <strong>Judge:</strong> {judge ? `Judge ${judge.number}${judge.name ? ` (${judge.name})` : ''}` : '___________________________'}
                  </span>
                </div>
              </div>
            </div>

            <div className="table-wrap print-sheet-table-wrap">
              <table className="print-sheet-table">
                <thead>
                  <tr>
                    <th style={{ width: 36 }}>#</th>
                    <th style={{ minWidth: 160 }}>{comp.entryType === 'group' ? 'Group / Team' : 'Contestant'}</th>
                    {comp.criteria.map((cr) => (
                      <th key={cr.id} className="num">
                        <div>{cr.name}</div>
                        <div style={{ fontWeight: 400, textTransform: 'none', fontSize: 10.5 }}>
                          max {cr.maxScore}{cr.weight !== null ? ` (${cr.weight}%)` : ''}
                        </div>
                      </th>
                    ))}
                    <th className="num" style={{ width: 72 }}>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {comp.contestants.map((ct, idx) => {
                    const rowVals = comp.criteria.map((cr) => getScore(ct.id, cr.code));
                    const hasAny = rowVals.some((v) => v !== '');
                    const sum = rowVals.reduce((acc, v) => acc + (v === '' ? 0 : Number(v)), 0);
                    return (
                      <tr key={ct.id}>
                        <td style={{ textAlign: 'center' }}>{idx + 1}</td>
                        <td>
                          <div style={{ fontWeight: 600 }}>{ct.name}</div>
                          {ct.affiliation && <div className="subtle" style={{ fontSize: 11 }}>{ct.affiliation}</div>}
                        </td>
                        {rowVals.map((val, i) => (
                          <td key={comp.criteria[i].id} className="num mono">{val}</td>
                        ))}
                        <td className="num mono" style={{ fontWeight: 700 }}>{hasAny ? Number(sum.toFixed(2)) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="row-between print-signatures">
              <div>
                <div className="print-sig-line" style={{ width: 240 }}>
                  Judge Signature &amp; Printed Name
                </div>
              </div>
              <div>
                <div className="print-sig-line" style={{ width: 180 }}>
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
