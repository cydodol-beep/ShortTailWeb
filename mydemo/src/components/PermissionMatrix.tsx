import { useState } from 'react';
import { MODULES } from '../lib/adminModules';
import { supabase } from '../lib/supabase';
import { btn, ErrorLine, input } from './ui';

// Matriks permission per menu sidebar. Pilihan kelompok hanya jalan pintas: tetap memakai
// admin_set_role_permission per izin, jadi pemeriksaan dan audit di database tidak berubah.

export interface Permission {
  id: string;
  code: string;
  module: string;
  description: string;
}
interface Role {
  code: string;
  label: string;
}
interface Group {
  label: string;
  menu?: string;
  needs: string[];
  note?: string;
  perms: Permission[];
}
interface Level {
  name: string;
  codes: string[];
}

const DEFAULTS = 'bawaan';
const isView = (p: Permission) => /\.(view|access)$/.test(p.code);
const isSensitive = (p: Permission) => p.description.includes('(sensitif)');
const text = (p: Permission) => p.description.replace(/\s*\(sensitif\)/, '');

// Mengelola admin hanya untuk Master Admin (migrasi 1400), jadi izin lama ini tidak berpengaruh lagi.
const MASTER_ONLY = new Set(['admin_users.invite', 'admin_users.deactivate', 'admin_roles.assign']);

function groupPermissions(all: Permission[]): Group[] {
  const perms = all.filter((p) => !MASTER_ONLY.has(p.code));
  const used = new Set<string>();
  const take = (modules: string[]) =>
    perms
      .filter((p) => modules.includes(p.module))
      .sort((a, b) => Number(isView(b)) - Number(isView(a)) || Number(isSensitive(a)) - Number(isSensitive(b)))
      .map((p) => (used.add(p.code), p));
  const groups: Group[] = MODULES.map((m) => ({ label: m.label, menu: m.permission, needs: m.needs ?? [], perms: take(m.groups) }));
  groups.push({ label: 'Belum ada menunya', needs: [], note: 'Izin ini disiapkan untuk fitur berikutnya dan belum berpengaruh.', perms: take(['dashboard', 'payments', 'reports']) });
  // Izin baru yang belum dipetakan tetap terlihat.
  groups.push({ label: 'Lainnya', needs: [], perms: perms.filter((p) => !used.has(p.code)) });
  return groups.filter((g) => g.perms.length > 0);
}

/** Pilihan akses. Tingkat yang isinya sama dengan tingkat sebelumnya dilewati. */
function levelsOf(group: Group): Level[] {
  const codes = (keep: (p: Permission) => boolean) => group.perms.filter(keep).map((p) => p.code);
  const all = [
    { name: 'Tanpa akses', codes: [] as string[] },
    { name: 'Lihat saja', codes: codes(isView) },
    { name: 'Kelola', codes: codes((p) => !isSensitive(p)) },
    { name: 'Penuh', codes: codes(() => true) },
  ];
  return all.filter((l, i) => i === 0 || l.codes.length > all[i - 1].codes.length);
}

export function PermissionMatrix({
  perms,
  roles,
  granted,
  editable,
  onChanged,
}: {
  perms: Permission[];
  roles: Role[];
  /** Isi: "kode_role:kode_permission". */
  granted: Set<string>;
  editable: boolean;
  onChanged: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ group: string; status: string; error: string | null } | null>(null);
  const byCode = new Map(perms.map((p) => [p.code, p]));

  async function apply(role: Role, group: Group, target: string[]) {
    if (!supabase) return;
    const wanted = new Set(target);
    const has = (code: string) => granted.has(`${role.code}:${code}`);
    const changes = group.perms
      .filter((p) => has(p.code) !== wanted.has(p.code))
      // Terakhir: tanpa izin ini, pengubah tidak bisa menyelesaikan perubahan lain pada role-nya sendiri.
      .sort((a, b) => Number(a.code === 'admin_permissions.manage') - Number(b.code === 'admin_permissions.manage'));
    const sensitive = changes.filter((p) => isSensitive(p) && wanted.has(p.code));
    if (sensitive.length > 0 && !window.confirm(`Beri ${role.label} izin sensitif ini?\n\n${sensitive.map((p) => `• ${text(p)}`).join('\n')}`)) return;
    setBusy(true);
    setResult({ group: group.label, status: 'Menyimpan…', error: null });
    let failure: string | null = null;
    for (const p of changes) {
      const { error: e } = await supabase.rpc('admin_set_role_permission', { p_role_code: role.code, p_permission_code: p.code, p_grant: wanted.has(p.code) });
      if (e) {
        failure = `${text(p)}: ${e.message}`;
        break;
      }
    }
    // Selalu dimuat ulang: jika berhenti di tengah, layar harus menunjukkan yang benar-benar tersimpan.
    await onChanged();
    setResult({ group: group.label, status: failure ? '' : `Tersimpan untuk ${role.label}.`, error: failure && `Belum semua perubahan tersimpan. ${failure}` });
    setBusy(false);
  }

  async function applyDefaults(role: Role) {
    if (!supabase) return;
    if (!window.confirm(`Kembalikan izin ${role.label} ke bawaan?\n\nIzin yang ditambah atau dicabut manual untuk role ini akan diganti. Semua admin dengan role ini langsung ikut.`)) return;
    setBusy(true);
    setResult({ group: DEFAULTS, status: 'Menyimpan…', error: null });
    const { error: e } = await supabase.rpc('admin_apply_role_defaults', { p_role_code: role.code });
    await onChanged();
    setResult({ group: DEFAULTS, status: e ? '' : `${role.label} memakai izin bawaan.`, error: e && `Belum tersimpan. ${e.message}` });
    setBusy(false);
  }

  return (
    <div>
      <h2 className="mb-2 font-semibold">Matriks permission</h2>
      <p className="text-sm text-ink-muted">
        Dikelompokkan sesuai menu. Perubahan langsung tersimpan. Master Admin memiliki semua izin dan tidak diatur di sini.
        {!editable && ' Anda hanya bisa melihat, tidak bisa mengubah.'}
      </p>
      <ul className="my-4 list-disc pl-6 text-sm text-ink-muted">
        <li>
          <strong>Lihat saja</strong>: membuka menu tanpa mengubah data.
        </li>
        <li>
          <strong>Kelola</strong>: semua izin kecuali yang sensitif.
        </li>
        <li>
          <strong>Penuh</strong>: termasuk izin sensitif, misalnya refund.
        </li>
      </ul>
      {editable && (
        <div className="card-surface mb-4 flex flex-col gap-2 p-4">
          <h3 className="text-lg font-bold">Izin bawaan per role</h3>
          <p className="text-sm text-ink-muted">
            Setiap role punya izin bawaan sesuai tugasnya, misalnya Staff Kasir: kasir, pesanan, pelanggan, produk, kategori, dan stok rendah. Admin yang ditugaskan ke role langsung memakai izin role itu.
          </p>
          <div className="flex flex-wrap gap-2">
            {roles.map((role) => (
              <button key={role.code} type="button" disabled={busy} onClick={() => void applyDefaults(role)} className={btn}>
                Pakai bawaan {role.label}
              </button>
            ))}
          </div>
          <p role="status" className="text-sm">
            {result?.group === DEFAULTS ? result.status : ''}
          </p>
          <ErrorLine message={result?.group === DEFAULTS ? result.error : null} />
        </div>
      )}
      <ul className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        {groupPermissions(perms).map((group) => {
          const levels = levelsOf(group);
          return (
            <li key={group.label} className="card-surface flex flex-col gap-4 p-4">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h3 className="text-lg font-bold">{group.label}</h3>
                <p role="status" className="text-sm">
                  {result?.group === group.label ? result.status : ''}
                </p>
              </div>
              <ErrorLine message={result?.group === group.label ? result.error : null} />
              {group.note && <p className="text-sm text-ink-muted">{group.note}</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                {roles.map((role) => {
                  const mine = group.perms.filter((p) => granted.has(`${role.code}:${p.code}`)).map((p) => p.code);
                  const current = levels.find((l) => l.codes.length === mine.length && l.codes.every((c) => mine.includes(c)));
                  const hidden = mine.length > 0 && group.menu && !mine.includes(group.menu);
                  const missing = mine.length > 0 ? group.needs.filter((c) => byCode.has(c) && !granted.has(`${role.code}:${c}`)) : [];
                  return (
                    <div key={role.code} className="flex flex-col gap-2 text-sm">
                      <label className="flex flex-col gap-2 font-medium">
                        {role.label}
                        <select
                          aria-label={`Akses ${group.label} untuk ${role.label}`}
                          value={current?.name ?? 'Khusus'}
                          disabled={!editable || busy}
                          onChange={(e) => void apply(role, group, levels.find((l) => l.name === e.target.value)?.codes ?? mine)}
                          className={input}
                        >
                          {!current && (
                            <option value="Khusus" disabled>
                              Khusus ({mine.length} dari {group.perms.length})
                            </option>
                          )}
                          {levels.map((l) => (
                            <option key={l.name}>{l.name}</option>
                          ))}
                        </select>
                      </label>
                      {hidden && <p className="text-red-700">Menu ini tidak tampil karena izin melihatnya belum diberikan.</p>}
                      {missing.length > 0 && <p className="text-ink-muted">Sebaiknya beri juga: {missing.map((c) => text(byCode.get(c)!)).join(', ')}.</p>}
                    </div>
                  );
                })}
              </div>
              <details>
                <summary className="flex min-h-12 cursor-pointer items-center text-sm font-semibold underline">Atur satu per satu ({group.perms.length} izin)</summary>
                <ul className="flex flex-col">
                  {group.perms.map((p) => (
                    <li key={p.id} className="border-t border-line py-2 text-sm">
                      <p>
                        {text(p)}
                        {isSensitive(p) && <span className="ml-2 rounded bg-gold-soft px-2 text-xs font-semibold">sensitif</span>}
                        <span className="block break-all font-mono text-xs text-ink-muted">{p.code}</span>
                      </p>
                      <div className="grid grid-cols-2 sm:grid-cols-4">
                        {roles.map((role) => {
                          const on = granted.has(`${role.code}:${p.code}`);
                          const mine = group.perms.filter((x) => granted.has(`${role.code}:${x.code}`)).map((x) => x.code);
                          return (
                            <label key={role.code} className="flex min-h-12 cursor-pointer items-center gap-2">
                              <input
                                type="checkbox"
                                aria-label={`${text(p)} untuk ${role.label}`}
                                checked={on}
                                disabled={!editable || busy}
                                onChange={() => void apply(role, group, on ? mine.filter((c) => c !== p.code) : [...mine, p.code])}
                                className="size-5 shrink-0"
                              />
                              {role.label}
                            </label>
                          );
                        })}
                      </div>
                    </li>
                  ))}
                </ul>
              </details>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
