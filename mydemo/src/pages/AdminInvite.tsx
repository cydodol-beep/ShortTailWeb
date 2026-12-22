import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { btn, btnPrimary, ErrorLine, input, Labeled } from '../components/ui';
import { useAuth } from '../lib/auth';
import { changePassword } from '../lib/customer';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { appPath } from '../seo/site';
import { Spinner } from '../components/BrandLoader';

// /admin/undangan#token=...&type=invite|recovery
// Token baru dipakai saat tombol ditekan, supaya pratinjau tautan di WhatsApp tidak menghabiskannya.
export function AdminInvite() {
  const { session } = useAuth();
  const [link] = useState(() => {
    const p = new URLSearchParams(window.location.hash.slice(1));
    const type = p.get('type');
    return { token: p.get('token') ?? '', type: type === 'recovery' ? ('recovery' as const) : ('invite' as const) };
  });
  const [password, setPassword] = useState('');
  const [verified, setVerified] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Token tidak tertinggal di alamat dan riwayat browser.
  useEffect(() => window.history.replaceState(window.history.state, '', window.location.pathname), []);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    // Jika kata sandinya ditolak, percobaan berikutnya tidak memakai token lagi: token sudah terpakai.
    if (!verified) {
      const { error: e } = await supabase.auth.verifyOtp({ token_hash: link.token, type: link.type });
      if (e) {
        setError(e.status ? 'Tautan sudah dipakai atau kedaluwarsa. Minta tautan baru kepada Master Admin.' : 'Server belum bisa dihubungi. Periksa koneksi internet, lalu coba lagi.');
        setBusy(false);
        return;
      }
      setVerified(true);
    }
    const message = await changePassword(password);
    if (message) {
      setError(message);
      setBusy(false);
      return;
    }
    // Muat ulang penuh supaya izin admin dibaca dari awal.
    window.location.assign(appPath('/admin'));
  }

  return (
    <main className="flex min-h-dvh items-center justify-center aurora p-6 text-ink">
      <Seo title="Buat Kata Sandi Admin" description="Undangan admin ShortTail.id." path="/admin/undangan" noindex />
      <div className="flex w-full max-w-sm flex-col gap-4">
        <h1 className="text-3xl font-bold">Buat kata sandi</h1>
        {!link.token ? (
          <>
            <p>Tautan ini tidak lengkap. Minta tautan baru kepada Master Admin.</p>
            <Link to="/admin/login" className={`${btn}`}>
              Ke halaman masuk
            </Link>
          </>
        ) : (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            {session && !verified && (
              <p className="rounded-lg border border-line bg-gold-soft p-4 text-sm">
                Browser ini sedang masuk sebagai {session.user.email}. Melanjutkan akan menggantinya dengan akun yang diundang.
              </p>
            )}
            <Labeled label="Kata sandi baru (minimal 8 huruf)">
              <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
            </Labeled>
            <ErrorLine message={error} />
            <button type="submit" disabled={busy} className={`${btnPrimary}`}>
              {busy && <Spinner />}
              {busy ? 'Menyimpan…' : 'Simpan dan masuk'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
