import { createContext, useContext, useEffect, useState } from 'react';
import { authApi } from '../api';
import { setToken } from '../api/client';

const AuthContext = createContext(null);

function normalizeUser(u, fallback = {}) {
  if (!u) return null;
  const state = u.location?.state ?? u.farm?.state ?? u.state ?? fallback.state ?? '';
  const district = u.location?.district ?? u.district ?? fallback.district ?? '';
  const village = u.location?.village ?? u.village ?? fallback.village ?? '';
  return {
    ...fallback,
    ...u,
    state,
    district,
    village,
    location: {
      state,
      district,
      village,
      ...(u.location || {}),
    },
  };
}

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const token = localStorage.getItem('agrimate_token');
    if (!token) {
      const saved = localStorage.getItem('agrimate_user');
      if (saved) {
        try { setUser(normalizeUser(JSON.parse(saved))); } catch {}
      }
      setLoading(false);
      return;
    }

    authApi.me()
      .then(({ user: u }) => {
        let extras = {};
        try {
          const saved = localStorage.getItem('agrimate_user');
          if (saved) extras = JSON.parse(saved);
        } catch {}
        const merged = normalizeUser(u, extras);
        setUser(merged);
        localStorage.setItem('agrimate_user', JSON.stringify(merged));
      })
      .catch((err) => {
        const deletedUser = err?.status === 404 && err?.data?.error === 'User not found';
        if (err?.status === 401 || deletedUser) {
          setToken(null);
          localStorage.removeItem('agrimate_user');
          setUser(null);
          return;
        }
        const saved = localStorage.getItem('agrimate_user');
        if (saved) {
          try { setUser(normalizeUser(JSON.parse(saved))); } catch {}
        }
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (email, password) => {
    const { token, user: u } = await authApi.signin({ email, password });
    const normalized = normalizeUser(u);
    setToken(token);
    setUser(normalized);
    localStorage.setItem('agrimate_user', JSON.stringify(normalized));
    return normalized;
  };

  const signup = async (data) => {
    const { token, user: u } = await authApi.signup({
      ...data,
      state:    data.state    || '',
      district: data.district || '',
      village:  data.village  || '',
      lang:     localStorage.getItem('agrimate_lang') || 'en',
    });
    const normalized = normalizeUser(u);
    setToken(token);
    setUser(normalized);
    localStorage.setItem('agrimate_user', JSON.stringify(normalized));
    return normalized;
  };

  const logout = () => {
    setToken(null);
    setUser(null);
    localStorage.removeItem('agrimate_user');
  };

  const updateUser = (updates) => {
    setUser(prev => {
      const updated = normalizeUser({ ...(prev || {}), ...updates }, prev || {});
      localStorage.setItem('agrimate_user', JSON.stringify(updated));
      return updated;
    });
  };

  return (
    <AuthContext.Provider value={{ user, loading, login, signup, logout, updateUser, isAuthenticated: !!user }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used within AuthProvider');
  return ctx;
}
