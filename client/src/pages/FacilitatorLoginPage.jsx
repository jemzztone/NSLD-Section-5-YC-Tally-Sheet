import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router';
import { Users, LogIn } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function FacilitatorLoginPage() {
  const { session, loading, loginFacilitator } = useAuth();
  const navigate = useNavigate();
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
  if (session.role === 'facilitator') return <Navigate to="/facilitator" replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginFacilitator(username.trim(), password);
      navigate('/facilitator', { replace: true });
    } catch (err) {
      setError(err.message || 'Sign-in failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout narrow>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="brand-mark"><Users size={18} /></span>
          <div>
            <h1 style={{ fontSize: '1.3rem', marginBottom: 0 }}>Facilitator Sign In</h1>
            <span className="subtle">Manage Manual Tally / Games, Contestants, and Teams / Local Churches</span>
          </div>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="fac-username">Username</label>
            <input
              id="fac-username"
              type="text"
              className="input"
              autoComplete="username"
              required
              value={username}
              onChange={(e) => setUsername(e.target.value)}
            />
          </div>

          <div className="field">
            <label htmlFor="fac-password">Password</label>
            <input
              id="fac-password"
              type="password"
              className="input"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </div>

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 6 }} disabled={busy}>
            <LogIn size={16} />
            {busy ? 'Signing in…' : 'Sign In'}
          </button>
        </form>
      </div>
    </Layout>
  );
}
