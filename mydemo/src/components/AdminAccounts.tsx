import { useState, type FormEvent } from 'react';
import { adminLinkUrl, manageAdmin, roleLabel, ROLES, type AdminAccount, type AdminLink } from '../lib/admins';
import { supabase } from '../lib/supabase';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled, Modal } from './ui';
import { Spinner } from './BrandLoader';

// Daftar admin. Tombol tambah, ubah, dan hapus hanya untuk Master Admin; database dan fungsi
// manage-admin menolak siapa pun selain Master Admin, terlepas dari tampilan ini.

type Dialog = { kind: 'form'; admin: AdminAccount | null } | { kind: 'link'; name: string; link: AdminLink } | null;

export function AdminAccounts({ admins, myId, onChanged }: { admins: AdminAccount[]; myId: string | undefined; onChanged: () => Promise<void> }) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const isMaster = admins.some((a) => a.user_id === myId && a.role_code === 'master_admin' && a.is_active);

  async function run(done: string, action: () => PromiseLike<{ error: { message: string } | null }>) {
    setBusy(true);
    setError(null);
    setStatus('');
    const { error: e } = await action();
    if (e) setError(e.message);
    else {
      await onChanged();
      setStatus(done);
    }
    setBusy(false);
  }
  function onRemove(a: AdminAccount) {
    const who = a.name ?? a.email;
    if (!window.confirm(`Hapus ${who} dari daftar admin?\n\nAkses adminnya langsung dicabut. Akun login dan riwayat kerjanya tetap ada, dan akun itu masih bisa dipakai sebagai pelanggan.`)) return;
    void run(`${who} dihapus dari daftar admin.`, () => supabase!.rpc('admin_remove', { p_target: a.user_id }));
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h2 className="font-semibold">Daftar admin</h2>
        {isMaster && (
          <button type="button" onClick={() => setDialog({ kind: 'form', admin: null })} className={`${btnPrimary}`}>
            Tambah admin
          </button>
        )}
      </div>
      {!isMaster && <p className="text-sm text-ink-muted">Hanya Master Admin yang bisa menambah, mengubah, atau menghapus admin.</p>}
      <ErrorLine message={error} />
      <p role="status" className="text-sm empty:hidden">
        {status}
      </p>
      <ul className="flex flex-col gap-2">
        {admins.map((a) => {
          const editable = isMaster && a.role_code !== 'master_admin' && a.user_id !== myId;
          return (
            <li key={a.user_id} className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-line bg-white p-4">
              <div className="min-w-0 flex-1 basis-48">
                <p className="break-words font-semibold">
                  {a.name ?? a.email}
                  {a.user_id === myId && <span className="ml-2 text-xs font-normal text-ink-muted">(Anda)</span>}
                </p>
                {a.name && <p className="break-all text-sm text-ink-muted">{a.email}</p>}
                <p className="text-sm">
                  {roleLabel(a.role_code)}
                  {!a.is_active && <span className="ml-2 font-semibold text-red-700">Nonaktif</span>}
                </p>
              </div>
              {editable && (
                <div className="flex flex-wrap gap-2">
                  <button type="button" disabled={busy} onClick={() => setDialog({ kind: 'form', admin: a })} className={`${btn}`}>
                    Ubah
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void run(`${a.name ?? a.email} ${a.is_active ? 'dinonaktifkan' : 'diaktifkan'}.`, () => supabase!.rpc('admin_set_active', { p_target: a.user_id, p_active: !a.is_active }))}
                    className={`${btn}`}
                  >
                    {a.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                  </button>
                  <button type="button" disabled={busy} onClick={() => onRemove(a)} className={`${btnDanger}`}>
                    Hapus
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
      {dialog?.kind === 'form' && (
        <Modal title={dialog.admin ? 'Ubah admin' : 'Tambah admin'} onClose={() => setDialog(null)}>
          <AdminForm
            admin={dialog.admin}
            onSaved={async (message, name, link) => {
              await onChanged();
              setError(null);
              setStatus(message);
              setDialog(link ? { kind: 'link', name, link } : null);
            }}
            onLink={(name, link) => setDialog({ kind: 'link', name, link })}
          />
        </Modal>
      )}
      {dialog?.kind === 'link' && (
        <Modal title="Tautan kata sandi" onClose={() => setDialog(null)}>
          <LinkPanel name={dialog.name} link={dialog.link} />
        </Modal>
      )}
    </div>
  );
}

function AdminForm({
  admin,
  onSaved,
  onLink,
}: {
  admin: AdminAccount | null;
  onSaved: (message: string, name: string, link: AdminLink | null) => Promise<void>;
  onLink: (name: string, link: AdminLink) => void;
}) {
  const [name, setName] = useState(admin?.name ?? '');
  const [email, setEmail] = useState(admin?.email ?? '');
  const [role, setRole] = useState(admin?.role_code ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function add(confirmExisting: boolean): Promise<void> {
    const reply = await manageAdmin({ action: 'add', email, name, role, confirm_existing: confirmExisting });
    if (reply.exists) {
      const ok = window.confirm(
        `${email.trim()} sudah punya akun di toko.\n\nPastikan dulu langsung ke orangnya bahwa akun itu benar miliknya, karena siapa pun bisa mendaftar memakai email orang lain. Pemilik akun itu akan mendapat akses ${roleLabel(role)} dengan kata sandi yang sudah ada.\n\nLanjutkan?`,
      );
      if (ok) return add(true);
      return;
    }
    if (reply.error) return setError(reply.error);
    await onSaved(`${name.trim()} ditambahkan sebagai ${roleLabel(role)}.`, name.trim(), reply.token ? { token: reply.token, type: 'invite' } : null);
  }

  async function update(a: AdminAccount): Promise<void> {
    // Email lebih dulu: paling mungkin ditolak, dan tidak ada yang tersimpan jika gagal.
    const mail = email.trim().toLowerCase();
    if (mail !== a.email.toLowerCase()) {
      const reply = await manageAdmin({ action: 'email', user_id: a.user_id, email: mail });
      if (reply.error) return setError(reply.error);
    }
    const steps = [
      name.trim() !== (a.name ?? '') && (() => supabase!.rpc('admin_set_name', { p_target: a.user_id, p_name: name })),
      role !== a.role_code && (() => supabase!.rpc('admin_assign_role', { p_target: a.user_id, p_role_code: role })),
    ];
    for (const step of steps) {
      if (!step) continue;
      const { error: e } = await step();
      if (e) return setError(e.message);
    }
    await onSaved(`Perubahan ${name.trim()} tersimpan.`, name.trim(), null);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    await (admin ? update(admin) : add(false));
    setBusy(false);
  }
  async function onNewLink(a: AdminAccount) {
    setBusy(true);
    const reply = await manageAdmin({ action: 'link', user_id: a.user_id });
    setBusy(false);
    if (reply.token && reply.type) onLink(a.name ?? a.email, { token: reply.token, type: reply.type });
    else setError(reply.error ?? 'Tautan gagal dibuat. Coba lagi.');
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      <Labeled label="Nama">
        <input required minLength={2} maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </Labeled>
      <Labeled label="Email untuk masuk">
        <input type="email" required maxLength={254} autoComplete="off" value={email} onChange={(e) => setEmail(e.target.value)} className={input} />
      </Labeled>
      <Labeled label="Role">
        <select required value={role} onChange={(e) => setRole(e.target.value)} className={input}>
          <option value="">Pilih role</option>
          {ROLES.map((r) => (
            <option key={r.code} value={r.code}>
              {r.label}
            </option>
          ))}
        </select>
      </Labeled>
      <ErrorLine message={error} />
      <button type="submit" disabled={busy} className={`${btnPrimary}`}>
        {busy && <Spinner />}
        {busy ? 'Menyimpan…' : 'Simpan'}
      </button>
      {admin ? (
        <button type="button" disabled={busy} onClick={() => void onNewLink(admin)} className={`${btn}`}>
          Buat tautan kata sandi baru
        </button>
      ) : (
        <p className="text-sm text-ink-muted">Setelah disimpan, Anda mendapat tautan untuk dikirim ke orangnya. Mereka membuat kata sandi sendiri lewat tautan itu.</p>
      )}
    </form>
  );
}

function LinkPanel({ name, link }: { name: string; link: AdminLink }) {
  const [copied, setCopied] = useState<boolean | null>(null);
  const url = adminLinkUrl(link);
  const message = `Halo ${name}, buat kata sandi admin ShortTail.id Anda lewat tautan ini:\n${url}`;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <p>
        Kirim tautan ini hanya kepada <strong>{name}</strong>. Siapa pun yang memegangnya bisa membuat kata sandi akun ini.
      </p>
      <p>Tautan hanya bisa dipakai sekali dan ada batas waktunya, biasanya 1 jam. Jika kedaluwarsa, buat yang baru lewat tombol Ubah.</p>
      <p className="break-all rounded-lg border border-line bg-white p-4 font-mono text-xs">{url}</p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() =>
            void navigator.clipboard.writeText(url).then(
              () => setCopied(true),
              () => setCopied(false),
            )
          }
          className={`${btnPrimary}`}
        >
          {copied ? 'Tersalin' : 'Salin tautan'}
        </button>
        <a href={`https://wa.me/?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={`${btn}`}>
          Kirim lewat WhatsApp
        </a>
      </div>
      {copied === false && <p role="alert">Tidak bisa menyalin otomatis. Salin manual dari kotak di atas.</p>}
    </div>
  );
}
