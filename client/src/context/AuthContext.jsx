import { createContext, useContext, useEffect, useState, useCallback } from 'react';
import { api } from '../api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState({ role: null });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const me = await api.get('/auth/me');
      setSession(me);
    } catch {
      setSession({ role: null });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    api.get('/auth/me')
      .then((me) => { if (active) setSession(me); })
      .catch(() => { if (active) setSession({ role: null }); })
      .finally(() => { if (active) setLoading(false); });
    const onUnauthorized = () => {
      if (active) setSession({ role: null });
    };
    window.addEventListener('auth:unauthorized', onUnauthorized);
    return () => {
      active = false;
      window.removeEventListener('auth:unauthorized', onUnauthorized);
    };
  }, []);

  const loginAdmin = async (username, password) => {
    const me = await api.post('/auth/admin/login', { username, password });
    setSession(me);
    return me;
  };

  const loginFacilitator = async (username, password) => {
    const me = await api.post('/auth/facilitator/login', { username, password });
    setSession(me);
    return me;
  };

  const loginJudge = async (code) => {
    const me = await api.post('/auth/judge/login', { code });
    setSession(me);
    return me;
  };

  const logout = async () => {
    await api.post('/auth/logout', {});
    setSession({ role: null });
  };

  return (
    <AuthContext.Provider value={{ session, loading, refresh, loginAdmin, loginFacilitator, loginJudge, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
