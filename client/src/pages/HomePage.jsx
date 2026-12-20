import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy, Flag, Building2, Sparkles, Flame, ArrowRight } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { api } from '../api.js';

export function HomePage() {
  const [publishedCount, setPublishedCount] = useState(0);

  useEffect(() => {
    let active = true;
    api.get('/public/results')
      .then((res) => { if (active) setPublishedCount(res.length); })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  return (
    <Layout>
      <div className="stack" style={{ gap: 28 }}>
        {/* Centered Conference Theme Hero */}
        <section className="card theme-hero">
          <div className="theme-hero-inner">
            <div className="theme-hero-top">
              <img
                src="/logo.svg"
                alt="NSLD Section 5 Youth Ministry Logo"
                className="theme-hero-logo"
              />
              <span className="badge badge-open">
                <Sparkles size={13} /> NSLD Section 5 · Youth Conference
              </span>
            </div>

            <div className="theme-lockup" aria-label="Maximum Impact — Identity That Leads to Mission">
              <span className="theme-word-maximum">maximum</span>
              <span className="theme-word-impact">impact</span>
              <span className="theme-tagline">IDENTITY THAT LEADS TO MISSION</span>
            </div>

            <p className="theme-lead">
              Official live event hub and real-time competition leaderboards for the
              <strong> NSLD Section 5 Youth Conference</strong>.
            </p>

            <div className="theme-hero-cta">
              <Link to="/results" className="btn btn-accent btn-lg">
                <Trophy size={18} />
                View Live General Tally &amp; Leaderboards
                <ArrowRight size={17} />
              </Link>
            </div>
          </div>
        </section>

        {/* About the Conference */}
        <section className="card event-info-card">
          <div className="row" style={{ gap: 14, alignItems: 'flex-start' }}>
            <div className="event-icon event-icon-orange" style={{ marginBottom: 0, flexShrink: 0 }}>
              <Flame size={22} />
            </div>
            <div>
              <h2 style={{ marginBottom: 6 }}>About the Conference</h2>
              <p className="muted" style={{ marginBottom: 0 }}>
                Empowering young people across NSLD Section 5 to stand firm in their identity in Christ
                and live out a bold, purpose-driven mission through worship, fellowship, and excellence.
              </p>
            </div>
          </div>
        </section>

        {/* Official General Tally Point System */}
        <section className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>Official General Tally Point System</h2>
              <p className="subtle" style={{ margin: 0 }}>
                {publishedCount > 0
                  ? `${publishedCount} official competition result${publishedCount === 1 ? '' : 's'} published so far.`
                  : 'Standings update automatically as each competition is finalized and published.'}
              </p>
            </div>
            <Link to="/results" className="btn btn-secondary btn-sm">
              <Trophy size={14} /> Open Tally Sheet
            </Link>
          </div>
          <div className="grid-2">
            <div style={{ padding: '14px 16px', borderRadius: 'var(--radius-sm)', background: 'var(--surface-muted)', border: '1px solid var(--border)' }}>
              <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                <Flag size={15} style={{ color: 'var(--accent)' }} />
                <strong>Team Competitions</strong>
              </div>
              <div className="subtle" style={{ lineHeight: 1.7 }}>
                1st Place: <strong style={{ color: '#fde047' }}>10 pts</strong> · 2nd Place: <strong style={{ color: '#f1f5f9' }}>8 pts</strong> · 3rd Place: <strong style={{ color: '#fdba74' }}>4 pts</strong> · 4th Place: <strong style={{ color: '#7dd3fc' }}>2 pts</strong>
              </div>
            </div>
            <div style={{ padding: '14px 16px', borderRadius: 'var(--radius-sm)', background: 'var(--surface-muted)', border: '1px solid var(--border)' }}>
              <div className="row" style={{ gap: 6, marginBottom: 6 }}>
                <Building2 size={15} style={{ color: '#fbbf24' }} />
                <strong>Local Church Competitions</strong>
              </div>
              <div className="subtle" style={{ lineHeight: 1.7 }}>
                1st: <strong style={{ color: '#fde047' }}>10 pts</strong> · 2nd: <strong style={{ color: '#f1f5f9' }}>8 pts</strong> · 3rd: <strong style={{ color: '#fdba74' }}>4 pts</strong> · With Participation: <strong style={{ color: '#34d399' }}>1 pt</strong> · No Participant: <strong>0 pts</strong>
              </div>
            </div>
          </div>
        </section>
      </div>
    </Layout>
  );
}
