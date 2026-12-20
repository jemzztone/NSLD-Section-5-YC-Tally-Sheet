import { useState } from 'react';
import { useNavigate, Navigate } from 'react-router';
import { UserCheck, KeyRound } from 'lucide-react';
import { Layout } from '../components/Layout.jsx';
import { Alert } from '../components/Alert.jsx';
import { useAuth } from '../context/AuthContext.jsx';

export function JudgeLoginPage() {
  const { session, loading, loginJudge } = useAuth();
  const navigate = useNavigate();
  const [code, setCode] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  if (loading) {
    return (
      <Layout narrow>
        <div className="card empty-state" style={{ marginTop: 20 }}><span className="spinner" /></div>
      </Layout>
    );
  }
  if (session.role === 'judge') return <Navigate to="/judge" replace />;

  const onSubmit = async (e) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      await loginJudge(code.trim());
      navigate('/judge', { replace: true });
    } catch (err) {
      setError(err.message || 'Invalid access code');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Layout narrow>
      <div className="card" style={{ marginTop: 20 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="brand-mark"><UserCheck size={18} /></span>
          <div>
            <h1 style={{ fontSize: '1.3rem', marginBottom: 0 }}>Judge Sign In</h1>
            <span className="subtle">Enter the access code provided by the competition administrator</span>
          </div>
        </div>

        {error && <Alert type="error">{error}</Alert>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="judge-code">Access Code</label>
            <input
              id="judge-code"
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

          <button type="submit" className="btn btn-primary btn-lg" style={{ width: '100%', marginTop: 6 }} disabled={busy}>
            <KeyRound size={16} />
            {busy ? 'Opening score sheet…' : 'Open Score Sheet'}
          </button>
        </form>
      </div>
    </Layout>
  );
}
