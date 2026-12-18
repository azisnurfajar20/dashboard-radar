import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { apiRequest } from './api';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
const supabaseKey = import.meta.env.VITE_SUPABASE_ANON_KEY || '';
export const supabaseConfigured = Boolean(supabaseUrl && supabaseKey);
export const supabase = supabaseConfigured ? createClient(supabaseUrl, supabaseKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
}) : null;

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [session, setSession] = useState(null);
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(supabaseConfigured);
  const [authError, setAuthError] = useState('');

  useEffect(() => {
    if (!supabase) return undefined;
    let current = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!current) return;
      if (error) setAuthError('Sesi tidak dapat dipulihkan. Silakan masuk kembali.');
      setSession(data?.session || null);
      if (!data?.session) setLoading(false);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!current) return;
      setSession(nextSession);
      if (!nextSession) {
        setUser(null);
        setLoading(false);
      }
    });
    return () => { current = false; data.subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if (!supabase || !session?.access_token) return;
    let current = true;
    setLoading(true);
    apiRequest('/api/auth/me', { token: session.access_token })
      .then(result => { if (current) { setUser(result.user); setAuthError(''); } })
      .catch(async error => {
        if (!current) return;
        setUser(null);
        setAuthError(error.message);
        await supabase.auth.signOut().catch(() => {});
      })
      .finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [session?.access_token]);

  const value = useMemo(() => ({
    session, user, loading, authError,
    async signIn(email, password) {
      if (!supabase) throw new Error('Supabase Auth belum dikonfigurasi. Isi VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY.');
      setAuthError('');
      const { data, error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
      if (error) throw new Error(error.message === 'Invalid login credentials' ? 'Email atau kata sandi tidak cocok.' : 'Login belum berhasil. Periksa akun Supabase dan coba lagi.');
      setSession(data.session);
    },
    async signOut() {
      if (supabase) await supabase.auth.signOut();
      setSession(null);
      setUser(null);
    },
  }), [session, user, loading, authError]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error('AuthProvider belum dipasang.');
  return context;
}
