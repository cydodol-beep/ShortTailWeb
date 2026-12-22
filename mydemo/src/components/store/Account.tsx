import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../../lib/auth';
import { authReturnError, changePassword, customerMessage, googleEnabled, isComplete, PROVINCES, saveProfile, sendReset, signInEmail, signInGoogle, signUp, type MyOrder, type Profile } from '../../lib/customer';
import { formatDate, formatRupiah, normalizePhoneID } from '../../lib/format';
import { supabase } from '../../lib/supabase';
import { field, primaryBtn, secondaryBtn, StoreDialog, StoreError } from './parts';
import { appPath } from '../../seo/site';
import { BrandLoader, Spinner } from '../BrandLoader';

export interface ProfileState {
  profile: Profile | null;
  loading: boolean;
  error: string | null;
  reload: () => Promise<void>;
}

function Label({ text, children }: { text: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-2 text-sm font-semibold">
      {text}
      {children}
    </label>
  );
}
const input = `${field} font-normal`;
const linkBtn = 'min-h-12 self-start text-sm font-semibold text-green-deep underline';

/** Masuk, daftar, dan lupa kata sandi. `next` adalah parameter alamat setelah kembali dari Google atau email. */
export function AuthForm({ next }: { next: string }) {
  const [mode, setMode] = useState<'masuk' | 'daftar' | 'lupa'>('masuk');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(authReturnError);
  const [sent, setSent] = useState<string | null>(null);
  const [google, setGoogle] = useState(false);
  useEffect(() => {
    let active = true;
    void googleEnabled().then((on) => active && setGoogle(on));
    return () => {
      active = false;
    };
  }, []);

  const go = (m: typeof mode) => {
    setMode(m);
    setError(null);
    setSent(null);
  };

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setSent(null);
    // Setelah berhasil masuk, komponen induk otomatis berganti ke langkah berikutnya.
    if (mode === 'masuk') setError(await signInEmail(email.trim(), password));
    else if (mode === 'daftar') {
      const result = await signUp(email.trim(), password, next);
      setError(result.error);
      if (result.needsEmail) setSent('Kami mengirim tautan konfirmasi ke email Anda. Buka tautan itu di browser ini untuk melanjutkan. Jika tidak ada, periksa folder spam.');
    } else {
      const message = await sendReset(email.trim());
      setError(message);
      if (!message) setSent('Jika email ini terdaftar, tautan untuk membuat kata sandi baru sudah dikirim.');
    }
    setBusy(false);
  }

  const submit = { masuk: 'Masuk', daftar: 'Daftar', lupa: 'Kirim tautan' }[mode];
  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <h3 className="text-xl font-bold">{{ masuk: 'Masuk ke akun Anda', daftar: 'Buat akun baru', lupa: 'Lupa kata sandi' }[mode]}</h3>
      {google && mode !== 'lupa' && (
        <>
          <button type="button" disabled={busy} onClick={() => void signInGoogle(next).then(setError)} className={`${secondaryBtn} w-full`}>
            Lanjut dengan Google
          </button>
          <p className="text-center text-sm text-ink-muted">atau pakai email</p>
        </>
      )}
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <Label text="Email">
          <input type="email" required maxLength={200} autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
        </Label>
        {mode !== 'lupa' && (
          <Label text="Kata sandi">
            <input
              type="password"
              required
              minLength={mode === 'daftar' ? 8 : undefined}
              maxLength={72}
              autoComplete={mode === 'daftar' ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className={input}
            />
            {mode === 'daftar' && <span className="font-normal text-ink-muted">Minimal 8 karakter.</span>}
          </Label>
        )}
        <StoreError message={error} />
        {sent && (
          <p role="status" className="rounded-xl bg-green-soft p-4 text-sm text-green-deep">
            {sent}
          </p>
        )}
        <button type="submit" disabled={busy} className={`${primaryBtn} w-full`}>
          {busy && <Spinner />}
          {busy ? 'Memproses…' : submit}
        </button>
      </form>
      <div className="flex flex-col">
        {mode !== 'daftar' && (
          <button type="button" onClick={() => go('daftar')} className={linkBtn}>
            Belum punya akun? Daftar
          </button>
        )}
        {mode !== 'masuk' && (
          <button type="button" onClick={() => go('masuk')} className={linkBtn}>
            Sudah punya akun? Masuk
          </button>
        )}
        {mode !== 'lupa' && (
          <button type="button" onClick={() => go('lupa')} className={linkBtn}>
            Lupa kata sandi
          </button>
        )}
      </div>
    </div>
  );
}

export function ProfileForm({ profile, onSaved, onCancel }: { profile: Profile | null; onSaved: () => Promise<void>; onCancel?: () => void }) {
  const [form, setForm] = useState({
    name: profile?.name ?? '',
    phone: profile?.phone ?? '',
    address: profile?.address ?? '',
    province: profile?.province ?? '',
    city: profile?.city ?? '',
    postcode: profile?.postcode ?? '',
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const bind = (key: keyof typeof form) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }), className: input });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!normalizePhoneID(form.phone)) return setError('Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890.');
    setBusy(true);
    setError(null);
    const message = await saveProfile(form);
    if (message) setError(message);
    else await onSaved();
    setBusy(false);
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto flex w-full max-w-md flex-col gap-4">
      <div>
        <h3 className="text-xl font-bold">{isComplete(profile) ? 'Ubah data pengiriman' : 'Lengkapi data pengiriman'}</h3>
        <p className="text-sm text-ink-muted">Dipakai untuk mengirim barang dan menghubungi Anda soal pesanan.</p>
      </div>
      <Label text="Nama lengkap">
        <input required minLength={2} maxLength={120} autoComplete="name" {...bind('name')} />
      </Label>
      <Label text="Nomor WhatsApp">
        <input required type="tel" maxLength={25} autoComplete="tel" {...bind('phone')} />
      </Label>
      <Label text="Alamat lengkap">
        <textarea required rows={3} minLength={8} maxLength={500} autoComplete="street-address" {...bind('address')} className={`${input} py-2`} />
      </Label>
      <Label text="Provinsi">
        <select required autoComplete="address-level1" {...bind('province')}>
          <option value="">Pilih provinsi</option>
          {/* Nilai lama dari admin bisa ditulis berbeda dari daftar ini. */}
          {form.province && !PROVINCES.includes(form.province) && <option>{form.province}</option>}
          {PROVINCES.map((p) => (
            <option key={p}>{p}</option>
          ))}
        </select>
      </Label>
      <Label text="Kota atau kabupaten">
        <input required minLength={2} maxLength={100} autoComplete="address-level2" {...bind('city')} />
      </Label>
      <Label text="Kode pos (opsional)">
        <input inputMode="numeric" pattern="[0-9]{5}" title="5 angka" maxLength={5} autoComplete="postal-code" {...bind('postcode')} />
      </Label>
      <StoreError message={error} />
      <div className="flex gap-2">
        {onCancel && (
          <button type="button" onClick={onCancel} className={secondaryBtn}>
            Batal
          </button>
        )}
        <button type="submit" disabled={busy} className={`${primaryBtn} flex-1`}>
          {busy && <Spinner />}
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
      </div>
    </form>
  );
}

const STATUS: Record<string, string> = {
  'quot/unpaid': 'Menunggu pembayaran',
  paid: 'Sudah dibayar',
  'Partial/Batch packed': 'Sedang dikemas',
  packed: 'Sudah dikemas',
  shipped: 'Dikirim',
  completed: 'Selesai',
  konsinyasi: 'Konsinyasi',
  cancelled: 'Dibatalkan',
  Retur: 'Dikembalikan',
};
const statusLabel = (o: MyOrder) => STATUS[o.status] ?? (Number(o.remaining) > 0 ? 'Menunggu pembayaran' : 'Diproses');

function Orders() {
  const [orders, setOrders] = useState<MyOrder[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let active = true;
    void supabase?.rpc('my_orders').then(({ data, error: e }) => {
      if (!active) return;
      if (e) setError(customerMessage(e));
      else setOrders((data ?? []) as MyOrder[]);
    });
    return () => {
      active = false;
    };
  }, []);
  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-lg font-bold">Pesanan saya</h3>
      <StoreError message={error} />
      {!orders ? (
        !error && <BrandLoader label="Memuat pesanan…" />
      ) : orders.length === 0 ? (
        <p className="text-ink-muted">Belum ada pesanan.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map((o) => (
            <li key={o.id}>
              <a href={appPath(`/?receipt=${o.id}`)} className="flex flex-col gap-2 rounded-2xl border border-line p-4 hover:border-green">
                <span className="flex flex-wrap justify-between gap-x-4 font-semibold">
                  <span>{o.order_number}</span>
                  <span className="tabular-nums">{formatRupiah(Number(o.total))}</span>
                </span>
                <span className="text-sm text-ink-muted">
                  {formatDate(o.created_at)} · {o.item_count} barang · {statusLabel(o)}
                </span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function PasswordForm({ onDone }: { onDone: () => void }) {
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    const message = await changePassword(password);
    setBusy(false);
    setError(message);
    if (!message) onDone();
  }
  return (
    <form onSubmit={onSubmit} className="mx-auto flex w-full max-w-md flex-col gap-4">
      <h3 className="text-xl font-bold">Buat kata sandi baru</h3>
      <Label text="Kata sandi baru">
        <input type="password" required minLength={8} maxLength={72} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
        <span className="font-normal text-ink-muted">Minimal 8 karakter.</span>
      </Label>
      <StoreError message={error} />
      <button type="submit" disabled={busy} className={primaryBtn}>
        {busy && <Spinner />}
        {busy ? 'Menyimpan…' : 'Simpan kata sandi'}
      </button>
    </form>
  );
}

export function AccountDialog({ state, resetPassword, onClose }: { state: ProfileState; resetPassword: boolean; onClose: () => void }) {
  const { loading, session, signOut } = useAuth();
  const [editing, setEditing] = useState(false);
  const [saved, setSaved] = useState(false);
  const { profile } = state;

  let body: ReactNode;
  if (loading || (session && state.loading)) body = <BrandLoader label="Memuat akun…" />;
  else if (!session)
    body = (
      <>
        {resetPassword && <StoreError message="Tautan sudah tidak berlaku. Minta tautan baru lewat Lupa kata sandi." />}
        <AuthForm next="akun=1" />
      </>
    );
  else if (resetPassword && !saved) body = <PasswordForm onDone={() => setSaved(true)} />;
  else if (state.error && !profile)
    body = (
      <>
        <StoreError message={state.error} />
        <button type="button" onClick={() => void state.reload()} className={`${secondaryBtn} self-start`}>
          Coba lagi
        </button>
      </>
    );
  else if (editing || !isComplete(profile))
    body = (
      <ProfileForm
        profile={profile}
        onCancel={editing ? () => setEditing(false) : undefined}
        onSaved={async () => {
          await state.reload();
          setEditing(false);
        }}
      />
    );
  else
    body = (
      <>
        {saved && (
          <p role="status" className="rounded-xl bg-green-soft p-4 text-sm text-green-deep">
            Kata sandi baru tersimpan.
          </p>
        )}
        <section className="flex flex-col gap-2 rounded-2xl bg-cream p-4 text-sm">
          <p className="text-base font-bold">{profile.name}</p>
          <p>{profile.phone}</p>
          <p>
            {profile.address}, {profile.city}, {profile.province} {profile.postcode}
          </p>
          <button type="button" onClick={() => setEditing(true)} className={linkBtn}>
            Ubah data
          </button>
        </section>
        <Link to="/anabul" className={`${secondaryBtn} self-start`}>
          Anabul saya
        </Link>
        <Orders />
      </>
    );

  return (
    <StoreDialog title="Akun" onClose={onClose}>
      <div className="flex flex-col gap-6">
        {body}
        {session && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 text-sm">
            <span className="break-all text-ink-muted">{session.user.email}</span>
            <button type="button" onClick={() => void signOut().then(onClose)} className={secondaryBtn}>
              Keluar
            </button>
          </div>
        )}
      </div>
    </StoreDialog>
  );
}
