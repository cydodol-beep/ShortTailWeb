import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

// Sisi klien hanya untuk UX: menyembunyikan menu dan mengarahkan rute.
// Keamanan tetap di RLS dan RPC (migrasi 0100 dan 0400). Pemeriksaan di sini tidak pernah cukup sendiri.

interface AuthState {
  loading: boolean;
  session: Session | null;
  isAdmin: boolean;
  can: (permissionCode: string) => boolean;
  signIn: (email: string, password: string) => Promise<string | null>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthState | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [permissions, setPermissions] = useState<ReadonlySet<string>>(new Set());

  const loadAdmin = useCallback(async () => {
    if (!supabase) return;
    const { data: active, error: activeError } = await supabase.rpc('is_active_admin');
    if (activeError || active !== true) {
      setIsAdmin(false);
      setPermissions(new Set());
      return;
    }
    const { data, error } = await supabase.rpc('admin_my_permissions');
    if (error) {
      setIsAdmin(false);
      setPermissions(new Set());
      return;
    }
    const rows = (data ?? []) as Array<{ permission_code: string }>;
    setIsAdmin(true);
    setPermissions(new Set(rows.map((row) => row.permission_code)));
  }, []);

  useEffect(() => {
    if (!supabase) {
      setLoading(false);
      return;
    }
    let mounted = true;

    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      if (data.session) await loadAdmin();
      if (mounted) setLoading(false);
    });

    const { data: subscription } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      if (next) {
        void loadAdmin();
      } else {
        setIsAdmin(false);
        setPermissions(new Set());
      }
    });

    return () => {
      mounted = false;
      subscription.subscription.unsubscribe();
    };
  }, [loadAdmin]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      if (!supabase) return 'Supabase belum dikonfigurasi.';
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) return 'Login gagal. Periksa email dan kata sandi.';
      // Muat izin sebelum mengembalikan, agar halaman tujuan tidak sempat menampilkan "akses ditolak".
      await loadAdmin();
      return null;
    },
    [loadAdmin],
  );

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
  }, []);

  const value = useMemo<AuthState>(
    () => ({
      loading,
      session,
      isAdmin,
      can: (code) => permissions.has(code),
      signIn,
      signOut,
    }),
    [loading, session, isAdmin, permissions, signIn, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth harus dipakai di dalam AuthProvider.');
  return ctx;
}
