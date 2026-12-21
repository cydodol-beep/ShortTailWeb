import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { DEFAULT_MESSAGE, GENDERS, PET_TYPES, petError, petPhotoUrl, updatePet, uploadPetPhoto, type Pet } from '../lib/pets';
import { supabase } from '../lib/supabase';

// Pengelolaan satu anabul. Dipakai pelanggan (/anabul) dan admin (/admin/anabul).
// Setiap bagian punya tombol Simpan sendiri dan hanya mengirim kolomnya sendiri.

export const petField = 'min-h-11 w-full rounded-2xl border border-slate-300 bg-white px-3 text-base font-normal text-slate-900 disabled:opacity-60 md:text-sm';
const base = 'inline-flex min-h-11 items-center justify-center rounded-full px-4 text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-50';
export const petPrimary = `${base} bg-sage text-white hover:brightness-90`;
export const petSecondary = `${base} border border-slate-300 bg-white text-slate-800 hover:bg-slate-100`;
export const petCard = 'rounded-[28px] border border-pet-border bg-white p-4 text-slate-900 shadow-sm sm:p-5';

export function PetError({ message }: { message: string | null }) {
  return message ? (
    <p role="alert" className="rounded-2xl border border-red-300 bg-red-50 p-3 text-sm text-red-800">
      {message}
    </p>
  ) : null;
}

type FieldDef = {
  key: string;
  label: string;
  kind?: 'text' | 'area' | 'date' | 'number' | 'select' | 'check' | 'tristate' | 'tel';
  options?: Record<string, string>;
  suggestions?: string[];
  required?: boolean;
  max?: number;
  placeholder?: string;
  hint?: string;
};
type Values = Record<string, string | boolean>;

const toForm = (fields: FieldDef[], row: Record<string, unknown> | null): Values =>
  Object.fromEntries(fields.map((f) => [f.key, f.kind === 'check' ? row?.[f.key] === true : row?.[f.key] === null || row?.[f.key] === undefined ? '' : String(row[f.key])]));
const fromForm = (fields: FieldDef[], v: Values) =>
  Object.fromEntries(
    fields.map((f) => {
      const x = v[f.key];
      if (typeof x === 'boolean') return [f.key, x];
      if (f.kind === 'tristate') return [f.key, x === '' ? null : x === 'true'];
      return [f.key, x.trim() === '' ? null : x.trim()];
    }),
  );

function Fields({ fields, values, onChange }: { fields: FieldDef[]; values: Values; onChange: (v: Values) => void }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const value = values[f.key];
        if (typeof value === 'boolean') {
          return (
            <label key={f.key} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm sm:col-span-2">
              <input type="checkbox" checked={value} onChange={(e) => onChange({ ...values, [f.key]: e.target.checked })} className="size-6 shrink-0 accent-sage" />
              <span>
                <span className="block font-semibold">{f.label}</span>
                {f.hint && <span className="text-slate-600">{f.hint}</span>}
              </span>
            </label>
          );
        }
        const common = { required: f.required, value, className: petField, onChange: (e: { target: { value: string } }) => onChange({ ...values, [f.key]: e.target.value }) };
        const options = f.kind === 'tristate' ? { true: 'Sudah', false: 'Belum' } : f.options;
        return (
          <label key={f.key} className={`flex flex-col gap-1 text-sm font-semibold ${f.kind === 'area' ? 'sm:col-span-2' : ''}`}>
            {f.label}
            {options ? (
              <select {...common}>
                <option value="">{f.required ? 'Pilih' : 'Belum diisi'}</option>
                {Object.entries(options).map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            ) : f.kind === 'area' ? (
              <textarea rows={3} maxLength={f.max} placeholder={f.placeholder} {...common} className={`${petField} py-2`} />
            ) : f.kind === 'number' ? (
              <input type="number" inputMode="decimal" min="0.01" max="9999" step="0.01" {...common} />
            ) : (
              <input type={f.kind ?? 'text'} maxLength={f.max} placeholder={f.placeholder} list={f.suggestions && `saran-${f.key}`} min={f.kind === 'date' ? '1950-01-01' : undefined} max={f.key === 'birth_date' ? new Date().toLocaleDateString('en-CA') : undefined} {...common} />
            )}
            {f.suggestions && (
              <datalist id={`saran-${f.key}`}>
                {f.suggestions.map((s) => (
                  <option key={s} value={s} />
                ))}
              </datalist>
            )}
            {f.hint && <span className="font-normal text-slate-600">{f.hint}</span>}
          </label>
        );
      })}
    </div>
  );
}

const IDENTITY: FieldDef[] = [
  { key: 'pet_name', label: 'Nama anabul', required: true, max: 60 },
  { key: 'pet_type', label: 'Jenis', kind: 'select', options: PET_TYPES, required: true },
  { key: 'breed', label: 'Ras', max: 80 },
  { key: 'gender', label: 'Jenis kelamin', kind: 'select', options: GENDERS },
  { key: 'birth_date', label: 'Tanggal lahir', kind: 'date' },
  { key: 'weight_kg', label: 'Berat (kg)', kind: 'number' },
  { key: 'color_markings', label: 'Warna dan ciri', max: 200 },
  { key: 'sterilized', label: 'Steril', kind: 'tristate' },
];
const BIO: FieldDef[] = [
  { key: 'favorite_food', label: 'Makanan favorit', max: 300 },
  { key: 'character_notes', label: 'Sifat dan kebiasaan', kind: 'area', max: 1000 },
  { key: 'preferences', label: 'Kesukaan', kind: 'area', max: 1000 },
  { key: 'special_notes', label: 'Catatan khusus', kind: 'area', max: 1000, hint: 'Hanya terlihat oleh Anda dan admin toko, tidak tampil di halaman QR.' },
];
const PLACEHOLDERS = 'Tulis [nama_anabul] dan [tag_number] di tempat nama dan nomor tag. Kosongkan untuk memakai pesan bawaan.';
const LOST: FieldDef[] = [
  { key: 'lost_found_note', label: 'Teks melengkung di atas foto', max: 40, placeholder: 'Tolong bantu aku pulang' },
  { key: 'temperament', label: 'Temperamen', max: 40, suggestions: ['Ramah', 'Pemalu', 'Mudah takut', 'Galak ke orang asing'] },
  { key: 'microchip_number', label: 'Nomor microchip', max: 40 },
  { key: 'lost_found_button_label', label: 'Tulisan tombol WhatsApp', max: 40, placeholder: 'Hubungi lewat WhatsApp' },
  { key: 'lost_found_custom_message', label: 'Pesan WhatsApp dari penemu', kind: 'area', max: 600, placeholder: DEFAULT_MESSAGE.lost_found, hint: PLACEHOLDERS },
  { key: 'show_lost_found_details', label: 'Tampilkan biodata lengkap', kind: 'check', hint: 'Termasuk vaksin, alergi, catatan medis, dan kontak dokter.' },
  { key: 'lost_found_gps_enabled', label: 'Kirim lokasi penemu otomatis dicentang', kind: 'check', hint: 'Penemu tetap bisa mematikannya, dan ponselnya selalu meminta izin dulu.' },
];
const PASSPORT: FieldDef[] = [
  { key: 'passport_whatsapp_message', label: 'Pesan WhatsApp', kind: 'area', max: 600, placeholder: DEFAULT_MESSAGE.passport, hint: PLACEHOLDERS },
  { key: 'passport_gps_enabled', label: 'Kirim lokasi pengirim otomatis dicentang', kind: 'check', hint: 'Pengirim tetap bisa mematikannya, dan ponselnya selalu meminta izin dulu.' },
];

/** Bagian yang bisa dibuka. Isi formulir tetap ada saat ditutup. */
function Section({ title, note, open = false, children }: { title: string; note?: string; open?: boolean; children: ReactNode }) {
  return (
    <details open={open} className={petCard}>
      <summary className="flex min-h-11 cursor-pointer items-center text-lg font-bold">{title}</summary>
      <div className="mt-2 flex flex-col gap-4">
        {note && <p className="text-sm text-slate-600">{note}</p>}
        {children}
      </div>
    </details>
  );
}

function ColumnsForm({ pet, fields, readOnly, onSaved }: { pet: Pet; fields: FieldDef[]; readOnly: boolean; onSaved: () => Promise<void> }) {
  const [values, setValues] = useState(() => toForm(fields, pet as unknown as Record<string, unknown>));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setSaved(false);
    const message = await updatePet(pet.id, fromForm(fields, values) as Partial<Pet>);
    setError(message);
    if (!message) {
      setSaved(true);
      await onSaved();
    }
    setBusy(false);
  }
  return (
    <form onSubmit={onSubmit}>
      <fieldset disabled={readOnly || busy} className="flex flex-col gap-4">
        <Fields
          fields={fields}
          values={values}
          onChange={(v) => {
            setValues(v);
            setSaved(false);
          }}
        />
        <PetError message={error} />
        {!readOnly && (
          <div className="flex items-center gap-3">
            <button type="submit" className={petPrimary}>
              {busy ? 'Menyimpan…' : 'Simpan'}
            </button>
            <span role="status" className="text-sm text-sage">
              {saved ? 'Tersimpan.' : ''}
            </span>
          </div>
        )}
      </fieldset>
    </form>
  );
}

const HISTORY: Array<{ table: string; title: string; add: string; order: string; fields: FieldDef[] }> = [
  {
    table: 'pet_vaccinations',
    title: 'Riwayat vaksin',
    add: 'Tambah vaksin',
    order: 'administered_on',
    fields: [
      { key: 'vaccine_name', label: 'Nama vaksin', required: true, max: 120 },
      { key: 'administered_on', label: 'Tanggal', kind: 'date' },
      { key: 'next_due_on', label: 'Jadwal berikutnya', kind: 'date' },
      { key: 'clinic_name', label: 'Klinik (tidak tampil publik)', max: 120 },
      { key: 'veterinarian_name', label: 'Dokter (tidak tampil publik)', max: 120 },
      { key: 'notes', label: 'Catatan (tidak tampil publik)', kind: 'area', max: 500 },
    ],
  },
  {
    table: 'pet_allergies',
    title: 'Alergi',
    add: 'Tambah alergi',
    order: 'created_at',
    fields: [
      { key: 'allergen', label: 'Alergi terhadap', required: true, max: 120 },
      { key: 'severity', label: 'Tingkat', kind: 'select', options: { ringan: 'Ringan', sedang: 'Sedang', berat: 'Berat' } },
      { key: 'reaction', label: 'Reaksi', kind: 'area', max: 300 },
      { key: 'notes', label: 'Catatan (tidak tampil publik)', kind: 'area', max: 500 },
    ],
  },
  {
    table: 'pet_medical_notes',
    title: 'Catatan medis',
    add: 'Tambah catatan',
    order: 'recorded_on',
    fields: [
      { key: 'description', label: 'Catatan', kind: 'area', required: true, max: 1000 },
      { key: 'record_type', label: 'Jenis', max: 80, placeholder: 'Operasi, pemeriksaan, obat' },
      { key: 'recorded_on', label: 'Tanggal', kind: 'date' },
      { key: 'clinic_name', label: 'Klinik (tidak tampil publik)', max: 120 },
      { key: 'veterinarian_name', label: 'Dokter (tidak tampil publik)', max: 120 },
    ],
  },
  {
    table: 'pet_veterinarian_contacts',
    title: 'Kontak dokter hewan',
    add: 'Tambah dokter',
    order: 'created_at',
    fields: [
      { key: 'clinic_name', label: 'Nama klinik', max: 120 },
      { key: 'veterinarian_name', label: 'Nama dokter', max: 120 },
      { key: 'phone', label: 'Telepon', kind: 'tel', max: 25 },
      { key: 'address', label: 'Alamat', kind: 'area', max: 300 },
      { key: 'notes', label: 'Catatan (tidak tampil publik)', kind: 'area', max: 500 },
      { key: 'is_primary', label: 'Dokter utama', kind: 'check' },
    ],
  },
];

type Row = Record<string, unknown> & { id: string };

function History({ petId, def, readOnly }: { petId: string; def: (typeof HISTORY)[number]; readOnly: boolean }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; values: Values } | null>(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase.from(def.table).select('*').eq('pet_id', petId).order(def.order, { ascending: false });
    if (e) setError(petError(e));
    else setRows((data ?? []) as Row[]);
  }, [def, petId]);
  useEffect(() => {
    void load();
  }, [load]);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || !editing) return;
    const row = fromForm(def.fields, editing.values);
    if (def.table === 'pet_veterinarian_contacts' && !row.clinic_name && !row.veterinarian_name) return setError('Isi nama klinik atau nama dokter.');
    setBusy(true);
    const table = supabase.from(def.table);
    const { error: e } = await (editing.id ? table.update(row).eq('id', editing.id) : table.insert({ ...row, pet_id: petId }));
    setBusy(false);
    setError(e ? petError(e) : null);
    if (e) return;
    setEditing(null);
    await load();
  }
  async function onDelete(row: Row) {
    if (!supabase || !window.confirm('Hapus catatan ini?')) return;
    const { error: e } = await supabase.from(def.table).delete().eq('id', row.id);
    setError(e ? petError(e) : null);
    await load();
  }

  return (
    <div className="flex flex-col gap-2 border-t border-pet-border pt-4 first:border-0 first:pt-0">
      <h3 className="font-bold">{def.title}</h3>
      <PetError message={error} />
      {rows?.length === 0 && !editing && <p className="text-sm text-slate-600">Belum ada.</p>}
      <ul className="flex flex-col gap-2">
        {rows?.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sage-soft p-3 text-sm">
            <span className="min-w-0 flex-1 break-words">
              {def.fields
                .filter((f) => f.kind !== 'check' && r[f.key])
                .slice(0, 3)
                .map((f) => String(r[f.key]))
                .join(' · ')}
              {r.is_primary === true && ' · utama'}
            </span>
            {!readOnly && (
              <span className="flex gap-1">
                <button type="button" onClick={() => setEditing({ id: r.id, values: toForm(def.fields, r) })} className={petSecondary}>
                  Ubah
                </button>
                <button type="button" onClick={() => void onDelete(r)} className={`${petSecondary} text-red-700`}>
                  Hapus
                </button>
              </span>
            )}
          </li>
        ))}
      </ul>
      {editing ? (
        <form onSubmit={onSubmit} className="flex flex-col gap-4 rounded-2xl border border-pet-border p-3">
          <Fields fields={def.fields} values={editing.values} onChange={(values) => setEditing({ ...editing, values })} />
          <div className="flex gap-2">
            <button type="submit" disabled={busy} className={petPrimary}>
              {busy ? 'Menyimpan…' : 'Simpan'}
            </button>
            <button type="button" onClick={() => setEditing(null)} className={petSecondary}>
              Batal
            </button>
          </div>
        </form>
      ) : (
        !readOnly && (
          <button type="button" onClick={() => setEditing({ id: null, values: toForm(def.fields, null) })} className={`${petSecondary} self-start`}>
            {def.add}
          </button>
        )
      )}
    </div>
  );
}

export function PetAvatar({ pet, className = 'size-16' }: { pet: Pick<Pet, 'pet_name' | 'photo_storage_path'>; className?: string }) {
  const src = petPhotoUrl(pet.photo_storage_path);
  return src ? (
    <img src={src} alt="" loading="lazy" className={`${className} shrink-0 rounded-full object-cover`} />
  ) : (
    <span aria-hidden="true" className={`${className} grid shrink-0 place-items-center rounded-full bg-sand text-xl font-bold text-terracotta`}>
      {pet.pet_name.charAt(0).toUpperCase()}
    </span>
  );
}

function Photo({ pet, readOnly, onSaved }: { pet: Pet; readOnly: boolean; onSaved: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-4">
        <PetAvatar pet={pet} className="size-24" />
        {!readOnly && (
          <label className={`${petSecondary} cursor-pointer focus-within:outline-3 focus-within:outline-emerald-500`}>
            {busy ? 'Mengunggah…' : pet.photo_storage_path ? 'Ganti foto' : 'Tambah foto'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={busy}
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                e.target.value = '';
                if (!file) return;
                setBusy(true);
                void uploadPetPhoto(pet.id, file).then(async (message) => {
                  setError(message);
                  if (!message) await onSaved();
                  setBusy(false);
                });
              }}
            />
          </label>
        )}
      </div>
      <PetError message={error} />
    </div>
  );
}

/** `key={pet.id}` wajib dipasang pemakai supaya isian tidak terbawa ke anabul lain. */
export function PetEditor({ pet, admin = false, readOnly = false, onSaved }: { pet: Pet; admin?: boolean; readOnly?: boolean; onSaved: () => Promise<void> }) {
  const props = { pet, readOnly, onSaved };
  return (
    <div className="flex flex-col gap-4">
      <Section title="Identitas" open>
        <Photo {...props} />
        <ColumnsForm {...props} fields={IDENTITY} />
      </Section>
      <Section title="Kebiasaan dan kesukaan">
        <ColumnsForm {...props} fields={BIO} />
      </Section>
      <Section title="Kesehatan" note="Selalu tampil di halaman Anabul Passport. Di Lost & Found hanya jika biodata lengkap ditampilkan.">
        {HISTORY.map((def) => (
          <History key={def.table} petId={pet.id} def={def} readOnly={readOnly} />
        ))}
      </Section>
      {/* Hanya admin; database juga menolaknya dari pelanggan (migrasi 1300). */}
      {admin && (
        <>
          <Section title="Pengaturan Lost & Found">
            <ColumnsForm {...props} fields={LOST} />
          </Section>
          <Section title="Pengaturan Anabul Passport">
            <ColumnsForm {...props} fields={PASSPORT} />
          </Section>
        </>
      )}
    </div>
  );
}

/** Formulir singkat untuk anabul baru. Mengembalikan id setelah tersimpan. */
export function NewPetForm({ customerId, onCreated, onCancel }: { customerId: string; onCreated: (id: string) => Promise<void>; onCancel?: () => void }) {
  const fields = IDENTITY.slice(0, 5);
  const [values, setValues] = useState(() => toForm(fields, null));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    const { data, error: e } = await supabase.from('customer_pets').insert({ ...fromForm(fields, values), customer_id: customerId }).select('id').single();
    if (e) setError(petError(e));
    else await onCreated((data as { id: string }).id);
    setBusy(false);
  }
  return (
    <form onSubmit={onSubmit} className={`${petCard} flex flex-col gap-4`}>
      <h2 className="text-lg font-bold">Tambah anabul</h2>
      <Fields fields={fields} values={values} onChange={setValues} />
      <PetError message={error} />
      <div className="flex gap-2">
        <button type="submit" disabled={busy} className={petPrimary}>
          {busy ? 'Menyimpan…' : 'Simpan'}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} className={petSecondary}>
            Batal
          </button>
        )}
      </div>
    </form>
  );
}
