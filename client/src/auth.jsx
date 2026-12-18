import { createContext, useContext, useEffect, useState } from 'react';
import { api, hasToken, onSessionExpired, setToken } from './api.js';

const AuthContext = createContext(null);
export const useAuth = () => useContext(AuthContext);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [ready, setReady] = useState(!hasToken());

  const logout = () => { setToken(null); setUser(null); };
  const enter = ({ token, user: u }) => { setToken(token); setUser(u); };

  useEffect(() => {
    onSessionExpired(logout);
    if (hasToken()) api.get('/auth/me').then(setUser).catch(() => {}).finally(() => setReady(true));
  }, []);

  if (!ready) return <p className="loading" role="status">Завантаження…</p>;
  return <AuthContext value={{ user, setUser, enter, logout }}>{children}</AuthContext>;
}
