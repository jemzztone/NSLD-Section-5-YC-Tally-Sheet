import { useState } from 'react';
import { useNavigate, Navigate, useSearchParams } from 'react-router';
import { UserCheck, Users, Shield, KeyRound, LogIn } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';

const ROLES = [
  { id: 'judge', label: 'Judge', Icon: UserCheck, subtitle: 'Enter the 8-character access code issued by the administrator' },
  { id: 'facilitator', label: 'Facilitator', Icon: Users, subtitle: 'Manage Manual Tally / Games, Contestants, and Teams / Local Churches' },
  { id: 'admin', label: 'Admin', Icon: Shield, subtitle: 'Authorized conference tabulators and administrators' },
];

export function LoginPage({ defaultRole }) {
  const [searchParams] = useSearchParams();
  const queryRole = searchParams.get('role');
  const initialRole = ROLES.some((r) => r.id === defaultRole)
    ? defaultRole
    : (ROLES.some((r) => r.id === queryRole) ? queryRole : 'judge');

  const { session, loading, loginAdmin, loginFacilitator, loginJudge } = useAuth();
  const navigate = useNavigate();

  const [role, setRole] = useState(initialRole);
  const [code, setCode] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (loading) {
    return (
      <Layout narrow>
        <div className="card empty-state" style={{ marginTop: 20 }}><span className="spinner" /></div>
      </Layout>
    );
  }
  if (session.role === 'admin') return <Navigate to="/admin" replace />;
  if (session.role === 'facilitator') return <Navigate to="/facilitator" replace />;
  if (session.role === 'judge') return <Navigate to="/judge" replace />;

  const activeMeta = ROLES.find((r) => r.id === role) || ROLES[0];
  const ActiveIcon = activeMeta.Icon;

  const switchRole = (nextRole) => {
    setRole(nextRole);
    setError(null);
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (role === 'judge') {
        await loginJudge(code.trim());
        navigate('/judge', { replace: true });
      } else if (role === 'facilitator') {
        await loginFacilitator(username.trim(), password);
        navigate('/facilitator', { replace: true });
      } else {
        await loginAdmin(username.trim(), password);
        navigate('/admin', { replace: true });
      }
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout narrow>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="row" style={{ marginBottom: 16 }}>
          <span className="brand-mark"><ActiveIcon size={18} /></span>
          <div>
            <h1 style={{ fontSize: '1.35rem', marginBottom: 0 }}>{activeMeta.label} Sign In</h1>
            <span className="subtle">{activeMeta.subtitle}</span>
          </div>
        </div>

        {/* Role Selector */}
        <div
          className="tabs"
          role="tablist"
          aria-label="Select sign-in role"
          style={{ marginBottom: 18, display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}
        >
          {ROLES.map(({ id, label, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={role === id}
              className={`tab${role === id ? ' active' : ''}`}
              style={{ justifyContent: 'center' }}
              onClick={() => switchRole(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {error && <Alert type="error">{error}</Alert>}

        <form onSubmit={onSubmit}>
          {role === 'judge' ? (
            <div className="field">
              <label htmlFor="login-judge-code">Access Code</label>
              <input
                id="login-judge-code"
                type="text"
                className="input mono"
                style={{ textTransform: 'uppercase', letterSpacing: '0.08em', fontSize: 18, textAlign: 'center' }}
                placeholder="XXXX-XXXX"
                autoComplete="off"
                autoCapitalize="characters"
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
              <span className="field-hint">8-character code (hyphens and spaces are optional).</span>
            </div>
          ) : (
            <>
              <div className="field">
                <label htmlFor="login-username">Username</label>
                <input
                  id="login-username"
                  type="text"
                  className="input"
                  autoComplete="username"
                  required
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="login-password">Password</label>
                <input
                  id="login-password"
                  type="password"
                  className="input"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
            </>
          )}

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 6 }} disabled={busy}>
            {role === 'judge' ? <KeyRound size={16} /> : <LogIn size={16} />}
            {busy
              ? (role === 'judge' ? 'Opening score sheet…' : 'Signing in…')
              : (role === 'judge' ? 'Open Score Sheet' : `Sign In as ${activeMeta.label}`)}
          </button>
        </form>
      </div>
    </Layout>
  );
}
