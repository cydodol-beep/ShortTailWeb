import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import type { CommissionType } from '../lib/consignment';
import { formatDate, formatRupiah } from '../lib/format';
import { supabase } from '../lib/supabase';
import { fetchConsignmentCatalog, rateLabel, type CatalogEntry, type CommissionRule, type SpecialPrice } from './ConsignmentForms';
import { btn, ErrorLine, input, Labeled, rpNumber } from './ui';

// Reseller aktif, harga khusus, tarif komisi, dan pendaftar. Reseller adalah pelanggan biasa yang ditandai.

export interface Reseller {
  id: string;
  name: string;
  phone: string | null;
  city: string | null;
}
interface Registration {
  id: string;
  name: string;
  phone: string;
  email: string;
  city: string | null;
  address: string | null;
  business_name: string | null;
  notes: string | null;
  reseller_type: 'shorttail_brand' | 'white_label';
  created_at: string;
}

export function ResellerPanel({ resellers, prices, rules, reload }: { resellers: Reseller[]; prices: SpecialPrice[]; rules: CommissionRule[]; reload: () => Promise<void> }) {
  const { can } = useAuth();
  const manage = can('resellers.manage');
  const [selected, setSelected] = useState('');
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [registrations, setRegistrations] = useState<Registration[]>([]);
  const [matches, setMatches] = useState<{ id: string; list: Array<{ customer_id: string; customer_name: string }> } | null>(null);
  const [search, setSearch] = useState('');
  const [candidates, setCandidates] = useState<Reseller[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const [priceKey, setPriceKey] = useState('');
  const [price, setPrice] = useState('');
  const [source, setSource] = useState('');
  const [month, setMonth] = useState('');
  const [type, setType] = useState<CommissionType>('percent');
  const [rate, setRate] = useState('');

  const loadRegistrations = useCallback(async () => {
    const { data, error: e } = await supabase!.from('reseller_registrations').select('*').eq('status', 'new').order('created_at');
    if (e) setError(e.message);
    else setRegistrations(data as Registration[]);
  }, []);
  useEffect(() => {
    void loadRegistrations();
    fetchConsignmentCatalog().then(setCatalog, (e: Error) => setError(e.message));
  }, [loadRegistrations]);

  // Kandidat reseller hanya bisa dicari oleh yang boleh melihat pelanggan.
  const term = search.replace(/[^\p{L}\p{N} ]/gu, '').trim();
  useEffect(() => {
    if (term.length < 2) return setCandidates([]);
    const timer = setTimeout(() => {
      void supabase!
        .from('customers')
        .select('id,name,phone,city')
        .eq('is_reseller', false)
        .or(`name.ilike.%${term}%,phone.ilike.%${term}%`)
        .limit(8)
        .then(({ data }) => setCandidates((data ?? []) as Reseller[]));
    }, 300);
    return () => clearTimeout(timer);
  }, [term]);

  async function run(fn: string, args: Record<string, unknown>): Promise<boolean> {
    setBusy(true);
    setError(null);
    const { error: e } = await supabase!.rpc(fn, args);
    if (e) setError(e.message);
    else await Promise.all([reload(), loadRegistrations()]);
    setBusy(false);
    return !e;
  }

  async function approve(id: string) {
    setError(null);
    const { data, error: e } = await supabase!.rpc('reseller_registration_matches', { p_id: id });
    if (e) return setError(e.message);
    if ((data as unknown[]).length > 0) setMatches({ id, list: data as Array<{ customer_id: string; customer_name: string }> });
    else await run('decide_reseller_registration', { p_id: id, p_approve: true });
  }

  const current = resellers.find((r) => r.id === selected);
  const entry = catalog.find((c) => c.key === priceKey);
  const nameOf = (p: SpecialPrice) => catalog.find((c) => c.key === (p.variant_id ?? p.product_id));

  async function onPrice(event: FormEvent) {
    event.preventDefault();
    if (!entry) return;
    if (await run('set_reseller_special_price', { p_customer_id: selected, p_product_id: entry.productId, p_variant_id: entry.variantId, p_price: rpNumber(price) })) {
      setPriceKey('');
      setPrice('');
    }
  }
  async function onCommission(event: FormEvent) {
    event.preventDefault();
    const ok = await run('set_reseller_commission', {
      p_customer_id: selected,
      p_month: month ? `${month}-01` : null,
      p_from_source: source,
      p_commission_type: type,
      p_rate: Number(rate.replace(',', '.')) || 0,
    });
    if (ok) {
      setSource('');
      setRate('');
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <ErrorLine message={error} />
      {registrations.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Pendaftar baru ({registrations.length})</h2>
          {registrations.map((r) => (
            <div key={r.id} className="sketch-card flex flex-col gap-2 p-4 text-sm">
              <p className="break-words">
                <strong className="text-base">{r.name}</strong>
                {r.business_name && ` · ${r.business_name}`}
                <span className="block">
                  {r.phone} · {r.email}
                </span>
                <span className="block">{[r.address, r.city].filter(Boolean).join(', ')}</span>
                <span className="block text-ink-muted">
                  {r.reseller_type === 'white_label' ? 'Merek sendiri (white label)' : 'Produk ShortTail'} · {formatDate(r.created_at)}
                </span>
                {r.notes && <span className="block">Catatan: {r.notes}</span>}
              </p>
              {manage &&
                (matches?.id === r.id ? (
                  <div className="flex flex-col gap-2 rounded-lg border-2 border-ink bg-comic-yellow p-3">
                    <p>Nomor ini sudah dipakai pelanggan. Hubungkan ke pelanggan yang mana?</p>
                    {matches.list.map((m) => (
                      <button key={m.customer_id} type="button" disabled={busy} onClick={() => void run('decide_reseller_registration', { p_id: r.id, p_approve: true, p_customer_id: m.customer_id })} className={`${btn} bg-white`}>
                        {m.customer_name}
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} onClick={() => void approve(r.id)} className={`${btn} bg-mint`}>
                      Terima
                    </button>
                    <button type="button" disabled={busy} onClick={() => window.confirm(`Tolak pendaftaran ${r.name}?`) && void run('decide_reseller_registration', { p_id: r.id, p_approve: false })} className={`${btn} bg-white text-red-700`}>
                      Tolak
                    </button>
                  </div>
                ))}
            </div>
          ))}
        </section>
      )}

      <section className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Reseller aktif ({resellers.length})</h2>
        {manage && can('customers.view') && (
          <>
            <Labeled label="Jadikan pelanggan sebagai reseller: cari nama atau telepon">
              <input value={search} onChange={(e) => setSearch(e.target.value)} className={`${input} max-w-lg`} />
            </Labeled>
            {candidates.map((c) => (
              <button
                key={c.id}
                type="button"
                disabled={busy}
                onClick={() =>
                  void run('set_reseller_status', { p_customer_id: c.id, p_is_reseller: true }).then((ok) => {
                    if (!ok) return;
                    setSearch('');
                    setSelected(c.id);
                  })
                }
                className={`${btn} max-w-lg justify-between gap-3 bg-white`}
              >
                <span className="min-w-0 break-words text-left">{c.name}</span>
                <span className="shrink-0 text-xs">{c.phone}</span>
              </button>
            ))}
          </>
        )}
        {resellers.length === 0 && <p className="text-sm">Belum ada reseller.</p>}
        <div className="flex flex-wrap gap-2">
          {resellers.map((r) => (
            <button key={r.id} type="button" aria-pressed={r.id === selected} onClick={() => setSelected(r.id === selected ? '' : r.id)} className={`${btn} ${r.id === selected ? 'bg-comic-yellow' : 'bg-white'}`}>
              {r.name}
              {r.city && ` · ${r.city}`}
            </button>
          ))}
        </div>
      </section>

      {current && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="sketch-card flex min-w-0 flex-col gap-3 p-4">
            <h3 className="font-semibold">Harga khusus {current.name}</h3>
            <p className="text-sm">Harga setor per pcs. Hanya berlaku untuk konsinyasi, tidak di Kasir.</p>
            {prices
              .filter((p) => p.customer_id === selected)
              .map((p) => (
                <div key={p.id} className="flex items-center justify-between gap-3 border-b border-ink/20 pb-2 text-sm">
                  <span className="min-w-0 break-words">
                    {nameOf(p)?.name ?? 'Produk tidak aktif'}
                    <span className="block font-mono text-xs">
                      {nameOf(p) && `${formatRupiah(nameOf(p)!.price)} → `}
                      <strong>{formatRupiah(p.special_price)}</strong>
                    </span>
                  </span>
                  {manage && (
                    <button type="button" disabled={busy} onClick={() => void run('set_reseller_special_price', { p_customer_id: selected, p_product_id: p.product_id, p_variant_id: p.variant_id, p_price: null })} className={`${btn} bg-white text-red-700`}>
                      Hapus
                    </button>
                  )}
                </div>
              ))}
            {manage && (
              <form onSubmit={onPrice} className="flex flex-col gap-3">
                <Labeled label="Barang">
                  <select required value={priceKey} onChange={(e) => setPriceKey(e.target.value)} className={input}>
                    <option value="">Pilih barang</option>
                    {catalog.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.name} ({formatRupiah(c.price)})
                      </option>
                    ))}
                  </select>
                </Labeled>
                <Labeled label="Harga setor (Rp)">
                  <input required inputMode="numeric" value={price} onChange={(e) => setPrice(e.target.value)} className={input} />
                </Labeled>
                <button type="submit" disabled={busy} className={`${btn} bg-mint`}>
                  Simpan harga khusus
                </button>
              </form>
            )}
          </section>

          <section className="sketch-card flex min-w-0 flex-col gap-3 p-4">
            <h3 className="font-semibold">Komisi khusus {current.name}</h3>
            <p className="text-sm">Persen dihitung dari harga eceran. Tarif ini muncul sebagai pilihan saat mencatat setoran.</p>
            {rules
              .filter((r) => r.customer_id === selected)
              .map((r) => (
                <div key={r.id} className="flex items-center justify-between gap-3 border-b border-ink/20 pb-2 text-sm">
                  <span className="min-w-0 break-words">
                    <strong>{r.from_source}</strong> {rateLabel(r.commission_type, r.commission_rate)}
                    <span className="block text-ink-muted">{r.month ? `Bulan ${r.month.slice(0, 7)}` : 'Setiap bulan'}</span>
                  </span>
                  {manage && (
                    <button type="button" disabled={busy} onClick={() => void run('set_reseller_commission', { p_customer_id: selected, p_month: r.month, p_from_source: r.from_source, p_commission_type: r.commission_type, p_rate: null })} className={`${btn} bg-white text-red-700`}>
                      Hapus
                    </button>
                  )}
                </div>
              ))}
            {manage && (
              <form onSubmit={onCommission} className="flex flex-col gap-3">
                <Labeled label="Sumber penjualan">
                  <input required minLength={2} maxLength={60} list="sumber-komisi" value={source} onChange={(e) => setSource(e.target.value)} className={input} />
                </Labeled>
                <datalist id="sumber-komisi">
                  <option value="Shopee" />
                  <option value="Tokopedia" />
                  <option value="TikTok Shop" />
                </datalist>
                <div className="flex gap-3">
                  <Labeled label="Jenis" className="min-w-0 flex-1">
                    <select value={type} onChange={(e) => setType(e.target.value as CommissionType)} className={input}>
                      <option value="percent">Persen</option>
                      <option value="amount">Rupiah per pcs</option>
                    </select>
                  </Labeled>
                  <Labeled label="Tarif" className="min-w-0 flex-1">
                    <input required inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} className={input} />
                  </Labeled>
                </div>
                <Labeled label="Bulan (kosongkan jika berlaku setiap bulan)">
                  <input type="month" value={month} onChange={(e) => setMonth(e.target.value)} className={input} />
                </Labeled>
                <button type="submit" disabled={busy} className={`${btn} bg-mint`}>
                  Simpan komisi
                </button>
              </form>
            )}
          </section>
          {manage && (
            <button
              type="button"
              disabled={busy}
              onClick={() => window.confirm(`Nonaktifkan ${current.name} sebagai reseller? Data pelanggannya tetap ada.`) && void run('set_reseller_status', { p_customer_id: selected, p_is_reseller: false })}
              className={`${btn} justify-self-start bg-white text-red-700`}
            >
              Nonaktifkan reseller
            </button>
          )}
        </div>
      )}
    </div>
  );
}
