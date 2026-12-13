import { useEffect, useState } from 'react';
import { useParams, Link, useNavigate } from 'react-router';
import { ArrowLeft, Settings, Scale, UserCheck, Users, Calculator, Trophy } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { StatusBadge, LockedBadge } from '../components/StatusBadge.jsx';
import { Alert } from '../components/Alert.jsx';
import { FormulaEditor } from '../components/FormulaEditor.jsx';
import { OverviewTab } from './competition/OverviewTab.jsx';
import { CriteriaTab } from './competition/CriteriaTab.jsx';
import { JudgesTab } from './competition/JudgesTab.jsx';
import { ContestantsTab } from './competition/ContestantsTab.jsx';
import { TallyTab } from './competition/TallyTab.jsx';
import { api } from '../api.js';

const TABS = [
  { id: 'overview', label: 'Overview', Icon: Settings },
  { id: 'criteria', label: 'Criteria', Icon: Scale },
  { id: 'judges', label: 'Judges', Icon: UserCheck },
  { id: 'contestants', label: 'Contestants', Icon: Users },
  { id: 'formula', label: 'Scoring Formula', Icon: Calculator },
  { id: 'tally', label: 'Tally & Results', Icon: Trophy },
];

export function AdminCompetitionPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [comp, setComp] = useState(null);
  const [tab, setTab] = useState('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    let active = true;
    api.get(`/competitions/${id}`)
      .then((data) => { if (active) { setComp(data); setError(null); } })
      .catch((e) => { if (active) setError(e.message || 'Failed to load competition'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [id]);

  const finalized = comp && (comp.status === 'finalized' || comp.status === 'published');
  const configDisabled = Boolean(comp && (finalized || comp.configLocked));

  const saveFormula = async (formula, mode) => {
    const updated = await api.put(`/competitions/${comp.id}/formula`, { formula, mode });
    setComp(updated);
  };

  return (
    <Layout>
      <div className="stack">
        <div className="no-print">
          <Link to="/admin" className="btn btn-ghost btn-sm" style={{ marginBottom: 8 }}>
            <ArrowLeft size={15} /> All Competitions
          </Link>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {loading ? (
          <div className="card empty-state"><span className="spinner" /></div>
        ) : comp ? (
          <>
            <div className="row-between">
              <div>
                <div className="row" style={{ gap: 8, marginBottom: 4 }}>
                  <h1 style={{ margin: 0 }}>{comp.name}</h1>
                  <StatusBadge status={comp.status} />
                  {comp.configLocked && <LockedBadge />}
                </div>
                <div className="row subtle">
                  {comp.category && <span>{comp.category}</span>}
                  <span>{comp.entryType === 'group' ? 'Group Competition' : 'Individual Competition'}</span>
                </div>
              </div>
            </div>

            {comp.configLocked && !finalized && (
              <Alert type="warning" title="Scoring configuration is locked">
                One or more judge score sheets have been submitted. To edit criteria, judge count, or formula, unlock the configuration from the Overview tab.
              </Alert>
            )}

            <div className="tabs no-print" role="tablist" aria-label="Competition sections">
              {TABS.map(({ id: tid, label, Icon }) => (
                <button
                  key={tid}
                  type="button"
                  role="tab"
                  aria-selected={tab === tid}
                  className={`tab${tab === tid ? ' active' : ''}`}
                  onClick={() => setTab(tid)}
                >
                  <Icon size={15} />
                  <span>{label}</span>
                </button>
              ))}
            </div>

            {tab === 'overview' && (
              <OverviewTab key={`${comp.id}-${comp.configVersion}-${comp.updatedAt}`} comp={comp} onUpdate={setComp} onDeleted={() => navigate('/admin', { replace: true })} />
            )}
            {tab === 'criteria' && (
              <CriteriaTab comp={comp} disabled={configDisabled} onUpdate={setComp} />
            )}
            {tab === 'judges' && (
              <JudgesTab comp={comp} disabled={configDisabled} onUpdate={setComp} />
            )}
            {tab === 'contestants' && (
              <ContestantsTab comp={comp} onUpdate={setComp} />
            )}
            {tab === 'formula' && (
              <FormulaEditor key={`${comp.id}-${comp.formula}`} competition={comp} disabled={configDisabled} onSave={saveFormula} />
            )}
            {tab === 'tally' && (
              <TallyTab comp={comp} onUpdate={setComp} />
            )}
          </>
        ) : null}
      </div>
    </Layout>
  );
}
