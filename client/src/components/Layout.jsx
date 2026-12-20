import { Link, NavLink, useNavigate } from 'react-router';
import { Trophy, Shield, UserCheck, LogOut } from 'lucide-react';
import { useAuth } from '../context/AuthContext.jsx';

export function Layout({ children, narrow = false }) {
  const { session, logout } = useAuth();
  const navigate = useNavigate();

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

            {session.role === 'judge' && (
              <NavLink to="/judge" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                <UserCheck size={16} />
                <span>Score Sheet</span>
              </NavLink>
            )}

            {!session.role && (
              <>
                <NavLink to="/judge/login" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  <UserCheck size={16} />
                  <span>Judge</span>
                </NavLink>
                <NavLink to="/admin/login" className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}>
                  <Shield size={16} />
                  <span>Admin</span>
                </NavLink>
              </>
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
          {children}
        </div>
      </main>

      <footer className="footer no-print">
        <div className="container row-between">
          <span>NSLD Section 5 – Youth Conference Tally Sheet</span>
          <span>Judging &amp; Competition Tallying System</span>
        </div>
      </footer>
    </div>
  );
}
