import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { Trophy, Flag, Building2, Sparkles, Flame, ArrowRight } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { api } from '../api.js';

export function HomePage() {
  const [tally, setTally] = useState(null);
  const [published, setPublished] = useState([]);

  useEffect(() => {
    let active = true;
    Promise.all([api.get('/public/general-tally'), api.get('/public/results')])
      .then(([gt, res]) => {
        if (!active) return;
        setTally(gt);
        setPublished(res);
      })
      .catch(() => {});
    return () => { active = false; };
  }, []);

  const teamCount = tally?.team?.standings?.length || 0;
  const churchCount = tally?.church?.standings?.length || 0;
  const teamLeader = tally?.team?.standings?.[0]?.totalPoints > 0 ? tally.team.standings[0] : null;
  const churchLeader = tally?.church?.standings?.[0]?.totalPoints > 0 ? tally.church.standings[0] : null;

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

        {/* Event Info Cards (No Login Buttons) */}
        <section className="grid-3">
          <div className="card event-info-card">
            <div className="event-icon event-icon-orange">
              <Flame size={22} />
            </div>
            <h3>About the Conference</h3>
            <p className="muted" style={{ marginBottom: 0 }}>
              Empowering young people across NSLD Section 5 to stand firm in their identity in Christ
              and live out a bold, purpose-driven mission through worship, fellowship, and excellence.
            </p>
          </div>

          <div className="card event-info-card">
            <div className="event-icon event-icon-sky">
              <Flag size={22} />
            </div>
            <h3>Team Events Standing</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              {teamCount > 0
                ? `${teamCount} competing team${teamCount === 1 ? '' : 's'} · ${tally?.team?.competitions?.length || 0} tallied event${(tally?.team?.competitions?.length || 0) === 1 ? '' : 's'}.`
                : 'Team competitions including ball games, board games, and group events.'}
              {teamLeader && (
                <>
                  {' '}Currently leading: <strong style={{ color: '#fde047' }}>{teamLeader.name}</strong> ({teamLeader.totalPoints} pts).
                </>
              )}
            </p>
            <Link to="/results" className="row" style={{ gap: 5, fontWeight: 700, fontSize: 14 }}>
              See Team Leaderboard <ArrowRight size={15} />
            </Link>
          </div>

          <div className="card event-info-card">
            <div className="event-icon event-icon-gold">
              <Building2 size={22} />
            </div>
            <h3>Local Church Competitions</h3>
            <p className="muted" style={{ marginBottom: 12 }}>
              {churchCount > 0
                ? `${churchCount} participating local church${churchCount === 1 ? '' : 'es'} · ${tally?.church?.competitions?.length || 0} tallied event${(tally?.church?.competitions?.length || 0) === 1 ? '' : 's'}.`
                : 'Local church showcases and judged competitions with live official results.'}
              {churchLeader && (
                <>
                  {' '}Currently leading: <strong style={{ color: '#fde047' }}>{churchLeader.name}</strong> ({churchLeader.totalPoints} pts).
                </>
              )}
            </p>
            <Link to="/results" className="row" style={{ gap: 5, fontWeight: 700, fontSize: 14 }}>
              See Church Leaderboard <ArrowRight size={15} />
            </Link>
          </div>
        </section>

        {/* Official Point System Info */}
        <section className="card">
          <div className="row-between" style={{ marginBottom: 12 }}>
            <div>
              <h2 style={{ marginBottom: 2 }}>Official General Tally Point System</h2>
              <p className="subtle" style={{ margin: 0 }}>
                {published.length > 0
                  ? `${published.length} official competition result${published.length === 1 ? '' : 's'} published so far.`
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
