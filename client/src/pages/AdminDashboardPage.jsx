import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router';
import { Plus, ClipboardList, ArrowRight, Users, Scale, UserCheck } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { StatusBadge, LockedBadge } from '../components/StatusBadge.jsx';
import { Alert } from '../components/Alert.jsx';
import { api } from '../api.js';

export function AdminDashboardPage() {
  const navigate = useNavigate();
  const [competitions, setCompetitions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [showNew, setShowNew] = useState(false);
  const [form, setForm] = useState({ name: '', category: '', entryType: 'individual', description: '' });
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    let active = true;
    api.get('/competitions')
      .then((data) => { if (active) setCompetitions(data); })
      .catch((e) => { if (active) setError(e.message || 'Failed to load competitions'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, []);

  const onCreate = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError(null);
    try {
      const created = await api.post('/competitions', form);
      navigate(`/admin/competitions/${created.id}`);
    } catch (err) {
      setError(err.message || 'Failed to create competition');
      setCreating(false);
    }
  };

  return (
    <Layout>
      <div className="stack">
        <div className="row-between">
          <div>
            <h1>Competitions</h1>
            <p className="muted" style={{ marginBottom: 0 }}>
              Create and configure each competition&apos;s criteria, judges, contestants, and scoring formula independently.
            </p>
          </div>
          <button type="button" className="btn btn-primary" onClick={() => setShowNew((v) => !v)}>
            <Plus size={16} />
            New Competition
          </button>
        </div>

        {error && <Alert type="error">{error}</Alert>}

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
                <label htmlFor="comp-category">Category (optional)</label>
                <input
                  id="comp-category"
                  type="text"
                  className="input"
                  maxLength={120}
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                />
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
                      <StatusBadge status={c.status} />
                      {c.configLocked && <LockedBadge />}
                    </div>
                    <div className="row subtle" style={{ gap: 14 }}>
                      {c.category && <span>{c.category}</span>}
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
      </div>
    </Layout>
  );
}
