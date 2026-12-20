import { useEffect, useState } from 'react';
import { Link, NavLink, useNavigate } from 'react-router';
import { Trophy, Shield, UserCheck, Users, LogIn, LogOut, WifiOff, RefreshCw, CheckCircle2 } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';
import { getOfflineQueue, syncOfflineQueue } from '../offlineQueue.js';

export function Layout({ children, narrow = false }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();
  const [online, setOnline] = useState(() => (typeof navigator === 'undefined' ? true : navigator.onLine));
  const [queuedCount, setQueuedCount] = useState(() => getOfflineQueue().length);
  const [syncing, setSyncing] = useState(false);
  const [syncedBanner, setSyncedBanner] = useState(null);

  useEffect(() => {
    const onOnline = () => {
      setOnline(true);
      if (getOfflineQueue().length > 0) syncOfflineQueue();
    };
    const onOffline = () => setOnline(false);
    const onQueueChange = (e) => setQueuedCount(e.detail?.count ?? getOfflineQueue().length);
    const onSyncStart = () => setSyncing(true);
    const onSyncDone = (e) => {
      setSyncing(false);
      setQueuedCount(e.detail?.remaining ?? getOfflineQueue().length);
      if (e.detail?.synced > 0 && (e.detail?.remaining ?? 0) === 0) {
        setSyncedBanner(`Synced ${e.detail.synced} offline change${e.detail.synced === 1 ? '' : 's'} to the server.`);
        setTimeout(() => setSyncedBanner(null), 5000);
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('offline:queue-change', onQueueChange);
    window.addEventListener('offline:sync-start', onSyncStart);
    window.addEventListener('offline:sync-done', onSyncDone);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('offline:queue-change', onQueueChange);
      window.removeEventListener('offline:sync-start', onSyncStart);
      window.removeEventListener('offline:sync-done', onSyncDone);
    };
  }, []);

  const onLogout = async () => {
    try {
      await logout();
    } catch {
      // Proceed to home even if logout request fails (e.g. offline/expired session).
    }
    navigate('/');
  };

  return (
    <div className="app-shell" data-can-print={session.role === 'admin' ? 'true' : 'false'}>
      {/* Playful Youth Conference floating background elements */}
      <div className="floating-bg no-print" aria-hidden="true">
        <span className="float-orb orb-1" />
        <span className="float-orb orb-2" />
        <span className="float-orb orb-3" />
        <span className="float-orb orb-4" />

        <svg className="float-shape shape-star-1" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.6 6.2L21 9l-5 4.4 1.5 6.6L12 16.6 6.5 20 8 13.4 3 9l6.4-.8L12 2z" />
        </svg>
        <svg className="float-shape shape-sparkle-1" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4L12 1z" />
        </svg>
        <svg className="float-shape shape-star-2" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 2l2.6 6.2L21 9l-5 4.4 1.5 6.6L12 16.6 6.5 20 8 13.4 3 9l6.4-.8L12 2z" />
        </svg>
        <svg className="float-shape shape-sparkle-2" viewBox="0 0 24 24" fill="currentColor">
          <path d="M12 1l2.4 8.6L23 12l-8.6 2.4L12 23l-2.4-8.6L1 12l8.6-2.4L12 1z" />
        </svg>
        <svg className="float-shape shape-bolt" viewBox="0 0 24 24" fill="currentColor">
          <path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z" />
        </svg>
        <span className="float-ring ring-1" />
        <span className="float-ring ring-2" />
        <span className="float-dot dot-1" />
        <span className="float-dot dot-2" />
        <span className="float-dot dot-3" />
      </div>

      <header className="topbar no-print">
        <div className="container topbar-inner">
          <Link to="/" className="brand">
            <span className="brand-mark">
              <img src="/logo.svg" alt="NSLD Section 5 Logo" className="brand-logo" />
            </span>
            <span>
              NSLD Section 5
              <span className="brand-sub">Youth Conference Tally Sheet</span>
            </span>
          </Link>

          <nav className="nav-links" aria-label="Primary">
            <NavLink to="/results" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
              <Trophy size={16} />
              <span>General Tally</span>
            </NavLink>

            {session.role === 'admin' && (
              <NavLink to="/admin" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <Shield size={16} />
                <span>Admin</span>
              </NavLink>
            )}

            {session.role === 'facilitator' && (
              <NavLink to="/facilitator" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <Users size={16} />
                <span>Facilitator</span>
              </NavLink>
            )}

            {session.role === 'judge' && (
              <NavLink to="/judge" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <UserCheck size={16} />
                <span>Score Sheet</span>
              </NavLink>
            )}

            {!session.role && (
              <NavLink to="/login" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <LogIn size={16} />
                <span>Sign In</span>
              </NavLink>
            )}

            {session.role && (
              <button type="button" className="btn btn-ghost btn-sm" onClick={onLogout} aria-label="Sign out">
                <LogOut size={15} />
                <span>Sign out</span>
              </button>
            )}
          </nav>
        </div>
      </header>

      <main className="main-content">
        <div className={narrow ? 'container-narrow' : 'container'}>
          {!online && (
            <div
              className="alert alert-warning no-print"
              role="status"
              style={{ marginBottom: 16, alignItems: 'center' }}
            >
              <WifiOff size={17} />
              <span>
                <strong>Offline mode</strong> — Working from cached data.
                {queuedCount > 0
                  ? ` ${queuedCount} change${queuedCount === 1 ? '' : 's'} saved locally and will auto-sync once you reconnect.`
                  : ' Any changes you make will be saved locally and auto-synced when online.'}
              </span>
            </div>
          )}
          {online && queuedCount > 0 && (
            <div
              className="alert alert-info no-print row-between"
              role="status"
              style={{ marginBottom: 16, alignItems: 'center', gap: 10 }}
            >
              <span>
                {syncing
                  ? `Syncing ${queuedCount} offline change${queuedCount === 1 ? '' : 's'}…`
                  : `${queuedCount} offline change${queuedCount === 1 ? '' : 's'} ready to sync.`}
              </span>
              <button type="button" className="btn btn-secondary btn-sm" disabled={syncing} onClick={() => syncOfflineQueue()}>
                <RefreshCw size={14} /> {syncing ? 'Syncing…' : 'Sync Now'}
              </button>
            </div>
          )}
          {online && syncedBanner && (
            <div className="alert alert-success no-print" role="status" style={{ marginBottom: 16, alignItems: 'center' }}>
              <CheckCircle2 size={17} />
              <span>{syncedBanner}</span>
            </div>
          )}
          {children}
        </div>
      </main>
    </div>
  );
}
