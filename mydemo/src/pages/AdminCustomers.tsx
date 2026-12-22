import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useAuth } from '../lib/auth';
import { FEATURES, PET_TYPES, type LinkType } from '../lib/pets';
import { supabase } from '../lib/supabase';

// Pelanggan: daftar, cari, tambah, ubah, dan tinjau duplikat telepon.
// Telepon dinormalisasi otomatis ke format 628… oleh database (migrasi 0450).
// Tidak ada merge otomatis: duplikat hanya ditampilkan untuk ditinjau.

interface CustomerRow {
  id: string;
  name: string;
  phone: string | null;
  phone_normalized: string | null;
  city: string | null;
  province: string | null;
  customer_pets?: CustomerPet[];
}
interface CustomerPet {
  id: string;
  pet_name: string;
  pet_type: string;
  // Satu tautan per anabul (migrasi 1500): Supabase mengirim objek atau null, data lama berupa daftar.
  pet_public_links: { link_type: LinkType; is_active: boolean } | Array<{ link_type: LinkType; is_active: boolean }> | null;
}
interface DuplicateRow {
  phone_normalized: string;
  customer_count: number;
  customer_ids: string[];
}

export function AdminCustomers() {
  const { can } = useAuth();
  const canCreate = can('customers.create');
  const canUpdate = can('customers.update');
  // Tanpa izin lihat anabul, database tidak mengirim anabul; kolomnya disembunyikan agar tidak terbaca "belum ada".
  const showPets = can('pets.view');

  const [rows, setRows] = useState<CustomerRow[]>([]);
  const [duplicates, setDuplicates] = useState<DuplicateRow[]>([]);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [city, setCity] = useState('');
  const [province, setProvince] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setError(null);
    const { data, error: e } = await supabase
      .from('customers')
      .select(`id,name,phone,phone_normalized,city,province${showPets ? ',customer_pets(id,pet_name,pet_type,pet_public_links(link_type,is_active))' : ''}`)
      .order('name')
      .limit(500);
    if (e) {
      setError(e.message);
      return;
    }
    setRows((data ?? []) as unknown as CustomerRow[]);

    if (can('customers.view')) {
      const { data: dup, error: dupError } = await supabase.rpc('customers_phone_duplicates');
      if (dupError) setError(dupError.message);
      else setDuplicates((dup ?? []) as DuplicateRow[]);
    }
  }, [can, showPets]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!supabase) return null;
  const db = supabase;

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    const { error: e } = await db.from('customers').insert({
      name: name.trim(),
      phone: phone.trim() || null,
      city: city.trim() || null,
      province: province.trim() || null,
    });
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    setName('');
    setPhone('');
    setCity('');
    setProvince('');
    await load();
  }

  async function onRename(c: CustomerRow) {
    const nextName = window.prompt('Nama pelanggan', c.name);
    if (nextName === null || nextName.trim() === '' || nextName.trim() === c.name) return;
    setBusy(true);
    const { error: e } = await db.from('customers').update({ name: nextName.trim() }).eq('id', c.id);
    setBusy(false);
    if (e) setError(e.message);
    else await load();
  }

  async function onChangePhone(c: CustomerRow) {
    const next = window.prompt('Nomor telepon (contoh 0812-3456-7890)', c.phone ?? '');
    if (next === null) return;
    setBusy(true);
    const { error: e } = await db.from('customers').update({ phone: next.trim() || null }).eq('id', c.id);
    setBusy(false);
    if (e) setError(e.message);
    else await load();
  }

  const q = search.trim().toLowerCase();
  const filtered = rows.filter((c) => {
    if (!q) return true;
    return c.name.toLowerCase().includes(q) || (c.phone_normalized ?? '').includes(q.replace(/\D/g, '') || '---');
  });
  const nameById = new Map(rows.map((c) => [c.id, c.name]));

  return (
    <section className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-semibold">Pelanggan</h1>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}

      <label className="flex flex-col gap-1 text-sm">
        Cari nama atau telepon
        <input value={search} onChange={(e) => setSearch(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
      </label>

      {canCreate && (
        <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            Nama
            <input required value={name} onChange={(e) => setName(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Telepon
            <input value={phone} onChange={(e) => setPhone(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Kota
            <input value={city} onChange={(e) => setCity(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            Provinsi
            <input value={province} onChange={(e) => setProvince(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
          </label>
          <button type="submit" disabled={busy} className="rounded-md border border-ink px-4 py-2 text-sm disabled:opacity-60">
            Tambah pelanggan
          </button>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[720px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink/30">
              <th className="py-2 pr-3">Nama</th>
              <th className="py-2 pr-3">Telepon</th>
              <th className="py-2 pr-3">Telepon (628)</th>
              <th className="py-2 pr-3">Kota</th>
              {showPets && <th className="py-2 pr-3">Anabul</th>}
              <th className="py-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((c) => (
              <tr key={c.id} className="border-b border-ink/10">
                <td className="py-2 pr-3">{c.name}</td>
                <td className="py-2 pr-3">{c.phone ?? '—'}</td>
                <td className="py-2 pr-3 font-mono text-xs">{c.phone_normalized ?? '—'}</td>
                <td className="py-2 pr-3">{[c.city, c.province].filter(Boolean).join(', ') || '—'}</td>
                {showPets && (
                  <td className="py-2 pr-3">
                    <PetSummary customer={c} />
                  </td>
                )}
                <td className="flex gap-2 py-2">
                  {canUpdate && (
                    <>
                      <button type="button" disabled={busy} onClick={() => void onRename(c)} className="rounded-md border border-ink px-2 py-1 text-xs">
                        Ubah nama
                      </button>
                      <button type="button" disabled={busy} onClick={() => void onChangePhone(c)} className="rounded-md border border-ink px-2 py-1 text-xs">
                        Ubah telepon
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {duplicates.length > 0 && (
        <div>
          <h2 className="mb-2 font-semibold">Telepon ganda untuk ditinjau</h2>
          <p className="mb-2 text-xs text-ink-muted">Tidak ada penggabungan otomatis. Tinjau manual sebelum mengubah data.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {duplicates.map((d) => (
              <li key={d.phone_normalized} className="rounded-md border border-amber-700/40 bg-white p-3">
                <span className="font-mono">{d.phone_normalized}</span> · {d.customer_count} pelanggan:{' '}
                {d.customer_ids.map((id) => nameById.get(id) ?? id).join(', ')}
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// Ringkasan anabul di baris pelanggan: jumlah, lalu nama, jenis, dan fitur tag yang aktif.
function PetSummary({ customer }: { customer: CustomerRow }) {
  const pets = customer.customer_pets ?? [];
  if (pets.length === 0) return <span className="text-ink-muted">Belum mengisi</span>;
  const q = customer.phone_normalized ?? customer.name;
  return (
    <div className="flex flex-col gap-1">
      <Link to={`/admin/anabul?q=${encodeURIComponent(q)}`} className="self-start rounded-full bg-mint px-2 py-0.5 text-xs font-semibold underline-offset-2 hover:underline">
        {pets.length} anabul
      </Link>
      <ul className="flex flex-col gap-0.5 text-xs">
        {pets.slice(0, 3).map((p) => {
          const links = Array.isArray(p.pet_public_links) ? p.pet_public_links : p.pet_public_links ? [p.pet_public_links] : [];
          const active = links.find((l) => l.is_active);
          return (
            <li key={p.id}>
              <span className="font-semibold">{p.pet_name}</span> · {PET_TYPES[p.pet_type] ?? p.pet_type}
              <span className="text-ink-muted"> · {active ? FEATURES[active.link_type] : 'tag belum aktif'}</span>
            </li>
          );
        })}
        {pets.length > 3 && <li className="text-ink-muted">+{pets.length - 3} lainnya</li>}
      </ul>
    </div>
  );
}
