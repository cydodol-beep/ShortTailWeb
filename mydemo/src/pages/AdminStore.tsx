import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { MediaUploader } from '../components/MediaUploader';
import { useAuth } from '../lib/auth';
import { invalidateCache } from '../lib/cache';
import { supabase } from '../lib/supabase';

// Pengaturan toko dan pembayaran, pengiriman (metode, tarif, simulator), dan diagnostik (baca saja).
// Pemeriksaan permission di sini hanya untuk tampilan. Database tetap penjaga utama (migrasi 0500).

type Result = { error: { message: string } | null };
type Row = Record<string, string | number | boolean | null>;

interface DiagRow {
  check_name: string;
  check_status: string;
  check_detail: string;
}
interface MethodRow {
  id: string;
  name: string;
  courier_code: string;
  service_code: string;
  etd_label: string | null;
  is_active: boolean;
}
interface RateRow {
  id: string;
  province_code: string;
  province_name: string;
  city_code: string | null;
  city_name: string | null;
  min_weight_grams: number;
  max_weight_grams: number | null;
  base_fee: number;
  additional_fee_per_kg: number;
  etd_min_days: number;
  etd_max_days: number;
  is_active: boolean;
}
interface QuoteRow {
  quote_rate_id: string;
  quote_fee: string;
  quote_etd_min: number;
  quote_etd_max: number;
  quote_is_free: boolean;
}

const rupiah = (n: number | string) =>
  new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(Number(n));

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {message}
    </p>
  );
}

function Field(props: { label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; disabled?: boolean }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      {props.label}
      <input
        type={props.type ?? 'text'}
        value={props.value}
        required={props.required}
        disabled={props.disabled}
        onChange={(e) => props.onChange(e.target.value)}
        className="rounded-md border border-ink/30 bg-white px-3 py-2 disabled:opacity-60"
      />
    </label>
  );
}

function Check(props: { label: string; checked: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input type="checkbox" checked={props.checked} disabled={props.disabled} onChange={(e) => props.onChange(e.target.checked)} />
      {props.label}
    </label>
  );
}

// ---------------------------------------------------------------------------
// Pengaturan toko dan pembayaran
// ---------------------------------------------------------------------------
const TEXT_FIELDS: Array<[string, string]> = [
  ['store_name', 'Nama toko'],
  ['store_description', 'Deskripsi'],
  ['store_email', 'Email toko'],
  ['store_phone', 'Telepon toko'],
  ['store_address', 'Alamat'],
  ['store_city', 'Kota'],
  ['store_province', 'Provinsi'],
  ['store_postal_code', 'Kode pos'],
  ['receipt_footer', 'Catatan kaki struk'],
];
const NUMBER_FIELDS: Array<[string, string]> = [
  ['tax_rate', 'PPN (%), ditambahkan ke harga barang saat checkout'],
  ['processing_days', 'Hari proses'],
  ['free_shipping_threshold', 'Ambang gratis ongkir (Rp)'],
  ['default_shipping_fee', 'Ongkir default (Rp)'],
  ['cod_fee', 'Biaya COD (Rp)'],
];
const BANK_FIELDS: Array<[string, string]> = [
  ['bank_name', 'Nama bank'],
  ['bank_account_number', 'Nomor rekening'],
  ['bank_account_name', 'Atas nama'],
];
const QRIS_FIELDS: Array<[string, string]> = [
  ['qris_max_amount', 'Batas total QRIS (Rp)'],
  ['qris_name', 'Nama QRIS'],
  ['qris_nmid', 'NMID'],
  ['qris_image_url', 'URL gambar QRIS'],
];

export function AdminStoreSettings() {
  const { can } = useAuth();
  const canUpdate = can('store_settings.update');
  const [form, setForm] = useState<Row | null>(null);
  const [diag, setDiag] = useState<DiagRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setError(null);
    const { data, error: e } = await supabase.from('store_settings').select('*').eq('id', 1).single();
    if (e) {
      setError(e.message);
      return;
    }
    setForm(data as Row);
    if (can('store_settings.view') || can('shipping.view')) {
      const { data: d, error: de } = await supabase.rpc('store_settings_diagnostics');
      if (de) setError(de.message);
      else setDiag((d ?? []) as DiagRow[]);
    }
  }, [can]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!supabase || !form) return error ? <ErrorLine message={error} /> : null;
  const db = supabase;
  const set = (key: string) => (value: string | boolean) => setForm((f) => (f ? { ...f, [key]: value } : f));
  const text = (key: string) => String(form[key] ?? '');
  const bool = (key: string) => Boolean(form[key]);

  async function onSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!form) return;
    setBusy(true);
    setError(null);
    setSaved(false);
    const payload: Row = {};
    for (const [key] of TEXT_FIELDS) payload[key] = text(key).trim() || null;
    for (const [key] of [...BANK_FIELDS, ...QRIS_FIELDS]) payload[key] = text(key).trim() || null;
    // Logo hanya diisi lewat upload; URL-nya harus ikut disimpan.
    payload.store_logo_url = text('store_logo_url').trim() || null;
    for (const [key] of NUMBER_FIELDS) payload[key] = Number(text(key)) || 0;
    payload.qris_max_amount = Number(text('qris_max_amount')) || 0;
    payload.free_shipping_enabled = bool('free_shipping_enabled');
    if ('discount_approval_percent' in form) payload.discount_approval_percent = Number(text('discount_approval_percent')) || 0;
    // Kosong = otomatis. Kolom ini baru ada setelah migrasi 0700.
    if ('print_items_per_page' in form) payload.print_items_per_page = Number(text('print_items_per_page')) || null;
    payload.enable_cod = bool('enable_cod');
    payload.qris_enabled = bool('qris_enabled');
    // Transfer bank selalu aktif (blueprint 3.1): tidak ada opsi untuk mematikannya dari UI.
    payload.bank_transfer_enabled = true;

    const { error: e } = await db.from('store_settings').update(payload).eq('id', 1);
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    invalidateCache('store-settings');
    setSaved(true);
    await load();
  }

  return (
    <section className="flex flex-col gap-8">
      <h1 className="font-display text-2xl font-semibold">Pengaturan toko</h1>
      <ErrorLine message={error} />
      {saved && <p className="text-sm text-green-800">Pengaturan tersimpan.</p>}

      <form onSubmit={onSave} className="flex flex-col gap-6">
        <fieldset disabled={!canUpdate} className="grid gap-3 md:grid-cols-2">
          <legend className="mb-2 font-semibold">Identitas toko</legend>
          {TEXT_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} value={text(key)} onChange={set(key)} />
          ))}
          {NUMBER_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} type="number" value={text(key)} onChange={set(key)} />
          ))}
          <Field label="Item per halaman cetak (kosong = otomatis)" type="number" value={text('print_items_per_page')} onChange={set('print_items_per_page')} />
          <Field label="Batas diskon tanpa persetujuan supervisor (%)" type="number" value={text('discount_approval_percent')} onChange={set('discount_approval_percent')} />
          <MediaUploader
            target="logo"
            label="Logo toko (JPG, PNG, WebP, atau SVG)"
            currentUrl={text('store_logo_url')}
            disabled={!canUpdate}
            onUploaded={(url) => set('store_logo_url')(url)}
          />
          <Check label="Gratis ongkir aktif" checked={bool('free_shipping_enabled')} onChange={set('free_shipping_enabled')} />
          <Check label="COD aktif" checked={bool('enable_cod')} onChange={set('enable_cod')} />
        </fieldset>

        <fieldset disabled={!canUpdate} className="grid gap-3 md:grid-cols-2">
          <legend className="mb-2 font-semibold">Transfer bank</legend>
          <p className="md:col-span-2 text-xs text-ink-muted">Transfer bank selalu tampil jika rekening sudah diisi.</p>
          {BANK_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} value={text(key)} onChange={set(key)} />
          ))}
        </fieldset>

        <fieldset disabled={!canUpdate} className="grid gap-3 md:grid-cols-2">
          <legend className="mb-2 font-semibold">QRIS</legend>
          <Check label="QRIS tampil" checked={bool('qris_enabled')} onChange={set('qris_enabled')} />
          <MediaUploader
            target="qris"
            label="Gambar QRIS (JPG, PNG, atau WebP)"
            currentUrl={text('qris_image_url')}
            disabled={!canUpdate}
            onUploaded={(url) => set('qris_image_url')(url)}
          />
          {QRIS_FIELDS.map(([key, label]) => (
            <Field key={key} label={label} type={key === 'qris_max_amount' ? 'number' : 'text'} value={text(key)} onChange={set(key)} />
          ))}
          <p className="md:col-span-2 text-xs text-ink-muted">QRIS hanya tampil jika aktif dan total belum melewati batas.</p>
        </fieldset>

        {canUpdate && (
          <button type="submit" disabled={busy} className="w-fit rounded-md border border-ink px-4 py-2 text-sm disabled:opacity-60">
            {busy ? 'Menyimpan…' : 'Simpan pengaturan'}
          </button>
        )}
      </form>

      {diag.length > 0 && (
        <div>
          <h2 className="mb-2 font-semibold">Diagnostik (baca saja)</h2>
          <p className="mb-2 text-xs text-ink-muted">Diagnostik tidak memperbaiki apa pun secara otomatis.</p>
          <ul className="flex flex-col gap-2 text-sm">
            {diag.map((d) => (
              <li key={d.check_name} className="flex justify-between rounded-md border border-ink/20 bg-white p-3">
                <span>{d.check_name}: {d.check_detail}</span>
                <strong className={d.check_status === 'ok' ? 'text-green-800' : 'text-amber-800'}>{d.check_status}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Pengiriman: metode, tarif, dan simulator
// ---------------------------------------------------------------------------
export function AdminShipping() {
  const { can } = useAuth();
  const canManage = can('shipping.manage');
  const [methods, setMethods] = useState<MethodRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState('');
  const [courier, setCourier] = useState('');
  const [service, setService] = useState('');
  const [etd, setEtd] = useState('');

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase
      .from('shipping_methods')
      .select('id,name,courier_code,service_code,etd_label,is_active')
      .order('name');
    if (e) setError(e.message);
    else setMethods((data ?? []) as MethodRow[]);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!supabase) return null;
  const db = supabase;

  async function run(action: () => PromiseLike<Result>) {
    setBusy(true);
    setError(null);
    const { error: e } = await action();
    setBusy(false);
    if (e) setError(e.message);
    else {
      invalidateCache('shipping');
      await load();
    }
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(() =>
      db.from('shipping_methods').insert({
        name: name.trim(),
        courier_code: courier.trim().toLowerCase(),
        service_code: service.trim().toUpperCase(),
        etd_label: etd.trim() || null,
        is_active: true,
      }),
    );
    setName('');
    setCourier('');
    setService('');
    setEtd('');
  }

  return (
    <section className="flex flex-col gap-8">
      <h1 className="font-display text-2xl font-semibold">Pengiriman</h1>
      <ErrorLine message={error} />

      {canManage && (
        <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
          <Field label="Nama layanan" value={name} onChange={setName} required />
          <Field label="Kode kurir" value={courier} onChange={setCourier} required />
          <Field label="Kode layanan" value={service} onChange={setService} required />
          <Field label="Estimasi (teks)" value={etd} onChange={setEtd} />
          <button type="submit" disabled={busy} className="rounded-md border border-ink px-4 py-2 text-sm disabled:opacity-60">
            Tambah metode
          </button>
        </form>
      )}

      <ul className="flex flex-col gap-3">
        {methods.map((m) => (
          <MethodCard key={m.id} method={m} canManage={canManage} busy={busy} run={run} />
        ))}
      </ul>

      <Simulator methods={methods} />
    </section>
  );
}

function MethodCard({
  method,
  canManage,
  busy,
  run,
}: {
  method: MethodRow;
  canManage: boolean;
  busy: boolean;
  run: (action: () => PromiseLike<Result>) => Promise<void>;
}) {
  const db = supabase!;
  const [open, setOpen] = useState(false);
  const [rates, setRates] = useState<RateRow[]>([]);
  const [error, setError] = useState<string | null>(null);

  const loadRates = useCallback(async () => {
    const { data, error: e } = await db
      .from('shipping_method_rates')
      .select('id,province_code,province_name,city_code,city_name,min_weight_grams,max_weight_grams,base_fee,additional_fee_per_kg,etd_min_days,etd_max_days,is_active')
      .eq('shipping_method_id', method.id)
      .order('province_name')
      .order('min_weight_grams');
    if (e) setError(e.message);
    else setRates((data ?? []) as RateRow[]);
  }, [db, method.id]);

  useEffect(() => {
    if (open) void loadRates();
  }, [open, loadRates]);

  const [prov, setProv] = useState('');
  const [provName, setProvName] = useState('');
  const [city, setCity] = useState('');
  const [cityName, setCityName] = useState('');
  const [min, setMin] = useState('0');
  const [max, setMax] = useState('');
  const [base, setBase] = useState('0');
  const [extra, setExtra] = useState('0');
  const [etdMin, setEtdMin] = useState('1');
  const [etdMax, setEtdMax] = useState('1');

  async function addRate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(() =>
      db.from('shipping_method_rates').insert({
        shipping_method_id: method.id,
        province_code: prov.trim(),
        province_name: provName.trim(),
        city_code: city.trim() || null,
        city_name: cityName.trim() || null,
        service_code: method.service_code,
        min_weight_grams: Number(min) || 0,
        max_weight_grams: max.trim() === '' ? null : Number(max),
        base_fee: Number(base) || 0,
        additional_fee_per_kg: Number(extra) || 0,
        etd_min_days: Number(etdMin) || 0,
        etd_max_days: Number(etdMax) || 0,
        is_active: true,
      }),
    );
    await loadRates();
  }

  return (
    <li className="rounded-md border border-ink/20 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <strong>{method.name}</strong>{' '}
          <span className="font-mono text-xs text-ink-muted">
            {method.courier_code.toUpperCase()} {method.service_code}
          </span>
          {method.etd_label && <span className="ml-2 text-xs text-ink-muted">{method.etd_label}</span>}
          <span className="ml-2 text-xs">{method.is_active ? 'Aktif' : 'Nonaktif'}</span>
        </div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setOpen(!open)} className="rounded-md border border-ink px-2 py-1 text-xs">
            {open ? 'Tutup tarif' : 'Tarif'}
          </button>
          {canManage && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void run(() => db.from('shipping_methods').update({ is_active: !method.is_active }).eq('id', method.id))}
              className="rounded-md border border-ink px-2 py-1 text-xs"
            >
              {method.is_active ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
          )}
        </div>
      </div>

      {open && (
        <div className="mt-4 flex flex-col gap-3">
          <ErrorLine message={error} />
          <table className="w-full min-w-[560px] border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-ink/30">
                <th className="py-1 pr-2">Provinsi</th>
                <th className="py-1 pr-2">Kota</th>
                <th className="py-1 pr-2">Berat (g)</th>
                <th className="py-1 pr-2">Base</th>
                <th className="py-1 pr-2">Per kg</th>
                <th className="py-1 pr-2">ETD (hari)</th>
                <th className="py-1">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {rates.map((r) => (
                <tr key={r.id} className="border-b border-ink/10">
                  <td className="py-1 pr-2">{r.province_name} ({r.province_code})</td>
                  <td className="py-1 pr-2">{r.city_name ? `${r.city_name} (${r.city_code})` : 'Semua kota'}</td>
                  <td className="py-1 pr-2">{r.min_weight_grams} – {r.max_weight_grams ?? '∞'}</td>
                  <td className="py-1 pr-2">{rupiah(r.base_fee)}</td>
                  <td className="py-1 pr-2">{rupiah(r.additional_fee_per_kg)}</td>
                  <td className="py-1 pr-2">{r.etd_min_days}–{r.etd_max_days}</td>
                  <td className="py-1">
                    {canManage && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm('Hapus tarif ini?')) {
                            void run(() => db.from('shipping_method_rates').delete().eq('id', r.id)).then(loadRates);
                          }
                        }}
                        className="rounded-md border border-red-700 px-2 py-0.5 text-red-700"
                      >
                        Hapus
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {canManage && (
            <form onSubmit={addRate} className="grid gap-2 md:grid-cols-4">
              <Field label="Kode provinsi" value={prov} onChange={setProv} required />
              <Field label="Nama provinsi" value={provName} onChange={setProvName} required />
              <Field label="Kode kota (kosong = semua)" value={city} onChange={setCity} />
              <Field label="Nama kota" value={cityName} onChange={setCityName} />
              <Field label="Berat min (g)" type="number" value={min} onChange={setMin} />
              <Field label="Berat max (g, kosong = tak terbatas)" type="number" value={max} onChange={setMax} />
              <Field label="Tarif dasar (Rp)" type="number" value={base} onChange={setBase} />
              <Field label="Tambahan per kg (Rp)" type="number" value={extra} onChange={setExtra} />
              <Field label="ETD min (hari)" type="number" value={etdMin} onChange={setEtdMin} />
              <Field label="ETD max (hari)" type="number" value={etdMax} onChange={setEtdMax} />
              <button type="submit" disabled={busy} className="self-end rounded-md border border-ink px-3 py-2 text-sm disabled:opacity-60">
                Tambah tarif
              </button>
            </form>
          )}
        </div>
      )}
    </li>
  );
}

function Simulator({ methods }: { methods: MethodRow[] }) {
  const [methodId, setMethodId] = useState('');
  const [prov, setProv] = useState('');
  const [city, setCity] = useState('');
  const [weight, setWeight] = useState('1000');
  const [subtotal, setSubtotal] = useState('0');
  const [result, setResult] = useState<QuoteRow | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onSimulate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!supabase) return;
    setError(null);
    setResult(null);
    const { data, error: e } = await supabase.rpc('shipping_quote', {
      p_method_id: methodId,
      p_province_code: prov.trim(),
      p_city_code: city.trim() || null,
      p_weight_grams: Number(weight),
      p_subtotal: Number(subtotal) || 0,
    });
    if (e) setError(e.message);
    else setResult(((data ?? []) as QuoteRow[])[0] ?? null);
  }

  return (
    <div>
      <h2 className="mb-2 font-semibold">Simulator ongkir</h2>
      <p className="mb-2 text-xs text-ink-muted">Memakai fungsi yang sama dengan POS dan WebStore.</p>
      <form onSubmit={onSimulate} className="grid gap-2 md:grid-cols-3">
        <label className="flex flex-col gap-1 text-sm">
          Metode
          <select value={methodId} onChange={(e) => setMethodId(e.target.value)} required className="rounded-md border border-ink/30 bg-white px-3 py-2">
            <option value="">Pilih</option>
            {methods.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </select>
        </label>
        <Field label="Kode provinsi" value={prov} onChange={setProv} required />
        <Field label="Kode kota (opsional)" value={city} onChange={setCity} />
        <Field label="Berat (g)" type="number" value={weight} onChange={setWeight} required />
        <Field label="Subtotal (Rp)" type="number" value={subtotal} onChange={setSubtotal} />
        <button type="submit" className="self-end rounded-md border border-ink px-3 py-2 text-sm">Hitung</button>
      </form>
      <div className="mt-3 text-sm">
        <ErrorLine message={error} />
        {result && (
          <p>
            Ongkir <strong>{rupiah(result.quote_fee)}</strong>
            {result.quote_is_free && ' (gratis ongkir)'} · estimasi {result.quote_etd_min}–{result.quote_etd_max} hari
          </p>
        )}
      </div>
    </div>
  );
}
