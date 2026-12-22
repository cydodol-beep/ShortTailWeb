import type { ReactNode } from 'react';
import { Navigate, useLocation } from 'react-router';
import { useAuth } from '../lib/auth';
import { isSupabaseConfigured } from '../lib/supabase';

// Gerbang area admin: harus login dan punya admin aktif.
export function RequireAdmin({ children }: { children: ReactNode }) {
  const { loading, session, isAdmin, signOut } = useAuth();
  const location = useLocation();

  if (!isSupabaseConfigured) {
    return <Notice title="Admin belum dikonfigurasi" body="Variabel VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY belum diisi." />;
  }
  if (loading) {
    return <Notice title="Memuat" body="Memeriksa sesi admin…" />;
  }
  if (!session) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  if (!isAdmin) {
    return (
      <Notice title="Akses ditolak" body={`Anda sedang masuk sebagai ${session.user.email ?? 'akun ini'}, yang tidak memiliki akses admin aktif. Keluar dulu, lalu masuk dengan akun admin.`}>
        <button type="button" onClick={() => void signOut()} className="mt-4 rounded-md border border-ink px-4 py-2 text-sm">
          Keluar
        </button>
      </Notice>
    );
  }
  return <>{children}</>;
}

function Notice({ title, body, children }: { title: string; body: string; children?: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-2 bg-sketch-paper p-6 text-center text-ink">
      <h1 className="font-display text-2xl font-semibold">{title}</h1>
      <p className="max-w-sm text-ink-muted">{body}</p>
      {children}
    </div>
  );
}
