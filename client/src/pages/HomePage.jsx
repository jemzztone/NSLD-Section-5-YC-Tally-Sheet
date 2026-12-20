import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Shield, UserCheck, Trophy, ArrowRight } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { api } from '../api.js';

export function HomePage() {
  const { session } = useAuth();
  const [published, setPublished] = useState([]);

  useEffect(() => {
    api.get('/public/results').then(setPublished).catch(() => {});
  }, []);

  return (
    <Layout>
      <div className="stack" style={{ gap: 28 }}>
        <section className="card" style={{ padding: '32px 24px' }}>
          <div style={{ maxWidth: 680 }}>
            <div className="row" style={{ gap: 16, marginBottom: 14, alignItems: 'center' }}>
              <img
                src="/logo.svg"
                alt="NSLD Section 5 Youth Ministry Logo"
                style={{
                  width: 72,
                  height: 72,
                  borderRadius: '50%',
                  objectFit: 'cover',
                  flexShrink: 0,
                  boxShadow: '0 6px 22px rgba(56, 189, 248, 0.28)',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                }}
              />
              <div>
                <span className="badge badge-open" style={{ marginBottom: 8 }}>NSLD Section 5</span>
                <h1 style={{ marginBottom: 0 }}>Youth Conference Tally Sheet</h1>
              </div>
            </div>
            <p className="muted" style={{ fontSize: 16, marginBottom: 20 }}>
              Digital judging score sheets and automated competition tallying for the NSLD Section 5 Youth Conference.
            </p>
            <div className="row">
              {session.role === 'judge' ? (
                <Link to="/judge" className="btn btn-primary btn-lg">
                  <UserCheck size={18} />
                  Open My Score Sheet
                </Link>
              ) : (
                <Link to="/judge/login" className="btn btn-primary btn-lg">
                  <UserCheck size={18} />
                  Judge Sign In
                </Link>
              )}

              {session.role === 'admin' ? (
                <Link to="/admin" className="btn btn-secondary btn-lg">
                  <Shield size={18} />
                  Admin Dashboard
                </Link>
              ) : (
                <Link to="/admin/login" className="btn btn-secondary btn-lg">
                  <Shield size={18} />
                  Admin Sign In
                </Link>
              )}

              <Link to="/results" className="btn btn-ghost btn-lg">
                <Trophy size={18} />
                General Tally &amp; Results
              </Link>
            </div>
          </div>
        </section>

        <section className="grid-3">
          <div className="card">
            <UserCheck size={22} style={{ color: 'var(--accent)', marginBottom: 10 }} />
            <h3>For Judges</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              Sign in with the access code issued by the conference administrator to record and submit your score sheet on any device.
            </p>
            <Link to={session.role === 'judge' ? '/judge' : '/judge/login'} className="row" style={{ gap: 4, fontWeight: 500, fontSize: 14 }}>
              {session.role === 'judge' ? 'Open score sheet' : 'Enter access code'} <ArrowRight size={15} />
            </Link>
          </div>

          <div className="card">
            <Shield size={22} style={{ color: 'var(--primary)', marginBottom: 10 }} />
            <h3>For Administrators</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              Configure competitions, judging criteria, judge counts, contestants, and scoring formulas using the visual builder or manual input.
            </p>
            <Link to={session.role === 'admin' ? '/admin' : '/admin/login'} className="row" style={{ gap: 4, fontWeight: 500, fontSize: 14 }}>
              {session.role === 'admin' ? 'Manage competitions' : 'Admin sign in'} <ArrowRight size={15} />
            </Link>
          </div>

          <div className="card">
            <Trophy size={22} style={{ color: 'var(--success)', marginBottom: 10 }} />
            <h3>Published Results</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              {published.length > 0
                ? `${published.length} competition result${published.length === 1 ? '' : 's'} currently published.`
                : 'Finalized and published competition standings appear here once released by the Admin.'}
            </p>
            <Link to="/results" className="row" style={{ gap: 4, fontWeight: 500, fontSize: 14 }}>
              View standings <ArrowRight size={15} />
            </Link>
          </div>
        </section>
      </div>
    </Layout>
  );
}
