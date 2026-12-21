import { useState, type FormEvent } from 'react';
import { Navigate, useNavigate } from 'react-router';
import { useAuth } from '../lib/auth';
import { Seo } from '../seo/Seo';

// Login admin: email dan kata sandi. Tidak ada pendaftaran mandiri, akun admin hanya lewat undangan.
export function AdminLogin() {
  const { loading, session, signIn } = useAuth();
  const navigate = useNavigate();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!loading && session) {
    return <Navigate to="/admin" replace />;
  }

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const message = await signIn(email.trim(), password);
    setBusy(false);
    if (message) {
      setError(message);
      return;
    }
    navigate('/admin', { replace: true });
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-sketch-paper p-6 text-ink">
      <Seo title="Masuk Admin" description="Masuk ke area administrasi ShortTail.id." path="/admin/login" noindex />
      <form onSubmit={onSubmit} className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="font-display text-3xl font-semibold">Masuk Admin</h1>
        <label className="flex flex-col gap-1 text-sm">
          Email
          <input
            type="email"
            autoComplete="username"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className="rounded-md border border-ink/30 bg-white px-3 py-2"
          />
        </label>
        <label className="flex flex-col gap-1 text-sm">
          Kata sandi
          <input
            type="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="rounded-md border border-ink/30 bg-white px-3 py-2"
          />
        </label>
        {error && (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="rounded-md border border-ink px-4 py-2 font-medium disabled:opacity-60">
          {busy ? 'Memproses…' : 'Masuk'}
        </button>
      </form>
    </main>
  );
}
