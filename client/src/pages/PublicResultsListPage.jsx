import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy, ArrowRight } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { api } from '../api.js';

export function PublicResultsListPage() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get('/public/results')
      .then(setItems)
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, []);

  return (
    <Layout>
      <div className="stack">
        <div>
          <h1>Published Competition Results</h1>
          <p className="muted">Official finalized standings released by the NSLD Section 5 Youth Conference administrators.</p>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        {loading ? (
          <div className="card empty-state"><span className="spinner" /></div>
        ) : items.length === 0 ? (
          <div className="card empty-state">
            <Trophy size={32} />
            <h3>No published results yet</h3>
            <p className="muted">Standings will appear here once competitions are finalized and published.</p>
          </div>
        ) : (
          <div className="grid-2">
            {items.map((c) => (
              <Link key={c.id} to={`/results/${c.id}`} className="card" style={{ display: 'block', color: 'inherit', textDecoration: 'none' }}>
                <div className="row-between" style={{ marginBottom: 6 }}>
                  <h2 style={{ margin: 0 }}>{c.name}</h2>
                  <ArrowRight size={17} style={{ color: 'var(--text-subtle)' }} />
                </div>
                <div className="row subtle">
                  {c.category && <span>{c.category}</span>}
                  <span>{c.entryType === 'group' ? 'Group Competition' : 'Individual Competition'}</span>
                  <span>Finalized {new Date(c.finalizedAt).toLocaleString()}</span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </Layout>
  );
}
