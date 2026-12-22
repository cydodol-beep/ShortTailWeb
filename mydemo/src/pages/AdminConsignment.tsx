import { useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { BatchForm, itemName, PaymentForm, ReturnForm, SaleForm, todayJakarta, type CommissionRule, type SpecialPrice, type StockItem } from '../components/ConsignmentForms';
import { ResellerPanel, type Reseller } from '../components/ResellerPanel';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled } from '../components/ui';
import { useAuth } from '../lib/auth';
import { invalidateCache } from '../lib/cache';
import { formatDate, formatRupiah } from '../lib/format';
import { supabase } from '../lib/supabase';
import { appPath } from '../seo/site';
import { BrandLoader } from '../components/BrandLoader';

// Konsinyasi (blueprint 5.7): daftar kontrak, reseller dan harga khusus, riwayat setoran.

type Status = 'active' | 'partial' | 'completed';
type PayStatus = 'paid' | 'partial' | 'pending';
interface Contract {
  id: string;
  consignment_number: string;
  customer_id: string;
  reseller_name: string;
  default_discount_percentage: number;
  consigned_date: string;
  due_date: string;
  status: Status;
  payment_status: PayStatus;
  total_quantity: number;
  total_retail_amount: number;
  total_net_amount: number;
  notes: string | null;
}
interface Sale {
  id: string;
  consignment_id: string;
  receipt_number: string;
  sale_date: string;
  is_stock_balance_mode: boolean;
  total_net_payable_to_store: number;
  total_special_commission: number;
  paid_amount: number;
  payment_status: PayStatus;
  voided_at: string | null;
  void_reason: string | null;
  notes: string | null;
  consignments?: { consignment_number: string; reseller_name: string };
}
interface Detail extends Contract {
  consignment_batches: Array<{ id: string; batch_number: number; batch_code: string; batch_date: string; due_date: string; status: Status; consignment_items: Array<Omit<StockItem, 'batch_number'> & { line_no: number }> }>;
  consignment_sales: Sale[];
  consignment_returns: Array<{ id: string; return_number: string; return_date: string; is_restocked: boolean; reason: string | null; voided_at: string | null; consignment_sale_id: string | null; consignment_return_items: Array<{ quantity: number }> }>;
}

const STATUS: Record<Status, [string, string]> = { active: ['Aktif', 'bg-[#FBCFE8]'], partial: ['Sebagian', 'bg-[#FFD23F]'], completed: ['Selesai', 'bg-[#A7F3D0]'] };
const PAY: Record<PayStatus, [string, string]> = { paid: ['Lunas', 'bg-[#6EE7B7]'], partial: ['Dibayar sebagian', 'bg-[#FFD23F]'], pending: ['Belum dibayar', 'bg-[#E9D5FF]'] };
const Badge = ({ of: [label, color] }: { of: [string, string] }) => <span className={`inline-block rounded border border-line px-2 text-xs font-semibold ${color}`}>{label}</span>;
const TABS = [
  ['daftar', 'Daftar konsinyasi'],
  ['reseller', 'Reseller & harga'],
  ['riwayat', 'Riwayat setoran'],
] as const;
const isLate = (c: { status: Status; due_date: string }) => c.status !== 'completed' && c.due_date < todayJakarta();

export function AdminConsignment() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const tab = params.get('tab') ?? 'daftar';
  const openId = params.get('id');
  const [contracts, setContracts] = useState<Contract[]>([]);
  const [resellers, setResellers] = useState<Reseller[]>([]);
  const [prices, setPrices] = useState<SpecialPrice[]>([]);
  const [rules, setRules] = useState<CommissionRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<Status | 'all'>('all');
  const [search, setSearch] = useState('');
  const [creating, setCreating] = useState(false);

  const load = useCallback(async () => {
    const db = supabase!;
    const [c, r, p, m] = await Promise.all([
      db.from('consignments').select('*').order('created_at', { ascending: false }).limit(500),
      db.from('customers').select('id,name,phone,city').eq('is_reseller', true).order('name'),
      db.from('reseller_special_prices').select('*'),
      db.from('reseller_special_commissions').select('*').order('from_source'),
    ]);
    setLoading(false);
    const e = c.error ?? r.error ?? p.error ?? m.error;
    if (e) return setError(e.message);
    setError(null);
    setContracts(c.data as Contract[]);
    setResellers(r.data as Reseller[]);
    setPrices(p.data as SpecialPrice[]);
    setRules(m.data as CommissionRule[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);

  if (openId) {
    return <ContractDetail key={openId} id={openId} prices={prices} rules={rules} onBack={() => setParams({})} onChanged={load} />;
  }

  const q = search.trim().toLowerCase();
  const visible = contracts.filter((c) => (filter === 'all' || c.status === filter) && (!q || `${c.consignment_number} ${c.reseller_name}`.toLowerCase().includes(q)));
  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Konsinyasi</h1>
        {can('resellers.manage') && (
          <button type="button" onClick={() => setCreating(true)} className={`${btnPrimary}`}>
            Konsinyasi baru
          </button>
        )}
      </div>
      <div role="tablist" aria-label="Bagian konsinyasi" className="flex flex-wrap gap-2">
        {TABS.map(([key, label]) => (
          <button key={key} type="button" role="tab" aria-selected={tab === key} onClick={() => setParams(key === 'daftar' ? {} : { tab: key })} className={`${btn} ${tab === key ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}>
            {label}
          </button>
        ))}
      </div>
      <ErrorLine message={error} />
      {loading && <BrandLoader label="Memuat konsinyasi…" />}
      {tab === 'reseller' && <ResellerPanel resellers={resellers} prices={prices} rules={rules} reload={load} />}
      {tab === 'riwayat' && <SalesHistory onOpen={(id) => setParams({ id })} />}
      {tab === 'daftar' && !loading && (
        <>
          <div className="flex flex-wrap items-end gap-4">
            <Labeled label="Cari nomor atau reseller" className="min-w-0 flex-1 basis-56">
              <input value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
            </Labeled>
            <div className="flex flex-wrap gap-2">
              {(['all', 'active', 'partial', 'completed'] as const).map((s) => (
                <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={`${btn} ${filter === s ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}>
                  {s === 'all' ? 'Semua' : STATUS[s][0]}
                </button>
              ))}
            </div>
          </div>
          {visible.length === 0 && <p className="text-sm">{contracts.length === 0 ? 'Belum ada konsinyasi.' : 'Tidak ada yang cocok.'}</p>}
          <ul className="grid gap-4 lg:grid-cols-2">
            {visible.map((c) => (
              <li key={c.id}>
                <button type="button" onClick={() => setParams({ id: c.id })} className="card-surface flex w-full flex-col gap-2 p-4 text-left text-sm">
                  <span className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold">{c.consignment_number}</span>
                    <span className="flex flex-wrap gap-2">
                      <Badge of={STATUS[c.status]} />
                      <Badge of={PAY[c.payment_status]} />
                    </span>
                  </span>
                  <strong className="break-words text-base">{c.reseller_name}</strong>
                  <span className="flex flex-wrap justify-between gap-2">
                    <span className={isLate(c) ? 'font-semibold text-red-700' : ''}>
                      {isLate(c) ? 'Lewat jatuh tempo' : 'Jatuh tempo'} {formatDate(c.due_date)}
                    </span>
                    <span className="font-mono tabular-nums">
                      {c.total_quantity} pcs · {formatRupiah(c.total_net_amount)}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {creating && (
        <BatchForm
          resellers={resellers}
          prices={prices}
          onClose={() => setCreating(false)}
          onDone={(id) => {
            setCreating(false);
            void load();
            setParams({ id });
          }}
        />
      )}
    </section>
  );
}

const DocLink = ({ href, children }: { href: string; children: string }) => (
  <a href={appPath(href)} target="_blank" rel="noreferrer" className={`${btn}`}>
    {children}
  </a>
);

function SaleRow({ sale, onPay, onVoid, onOpen }: { sale: Sale; onPay: () => void; onVoid: () => void; onOpen?: () => void }) {
  const { can } = useAuth();
  const settle = can('consignment.settle') && !sale.voided_at;
  const remaining = sale.total_net_payable_to_store - sale.paid_amount;
  return (
    <li className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-mono text-xs font-semibold">{sale.receipt_number}</span>
        <Badge of={sale.voided_at ? ['Dibatalkan', 'bg-[#FF6B35]'] : PAY[sale.payment_status]} />
      </div>
      {sale.consignments && (
        <p className="break-words">
          <strong>{sale.consignments.reseller_name}</strong> · {sale.consignments.consignment_number}
        </p>
      )}
      <p className="flex flex-wrap justify-between gap-2">
        <span>
          {formatDate(sale.sale_date)} · {sale.is_stock_balance_mode ? 'hitung sisa stok' : 'jumlah terjual'}
        </span>
        <strong className="font-mono tabular-nums">{formatRupiah(sale.total_net_payable_to_store)}</strong>
      </p>
      {!sale.voided_at && remaining > 0 && <p>Sisa tagihan {formatRupiah(remaining)}</p>}
      {sale.void_reason && <p className="break-words">Alasan batal: {sale.void_reason}</p>}
      {sale.notes && <p className="break-words">Catatan: {sale.notes}</p>}
      <div className="flex flex-wrap gap-2">
        <DocLink href={`/?csg_receipt=${sale.id}`}>Struk setoran</DocLink>
        {onOpen && (
          <button type="button" onClick={onOpen} className={`${btn}`}>
            Buka kontrak
          </button>
        )}
        {settle && remaining > 0 && (
          <button type="button" onClick={onPay} className={`${btnPrimary}`}>
            Catat pembayaran
          </button>
        )}
        {settle && (
          <button type="button" onClick={onVoid} className={`${btnDanger}`}>
            Batalkan
          </button>
        )}
      </div>
    </li>
  );
}

/** Pembatalan setoran: alasan wajib, dan uang yang sudah masuk harus dikembalikan. */
async function voidSale(sale: Sale): Promise<string | null> {
  const reason = window.prompt(`Alasan membatalkan ${sale.receipt_number}? Barang kembali dihitung sebagai titipan.`);
  if (!reason) return null;
  if (sale.paid_amount > 0 && !window.confirm(`Uang ${formatRupiah(sale.paid_amount)} harus Anda kembalikan ke reseller. Lanjutkan?`)) return null;
  const { error } = await supabase!.rpc('void_consignment_sale', { p_sale_id: sale.id, p_reason: reason, p_refund: sale.paid_amount > 0 });
  invalidateCache('catalog');
  return error?.message ?? null;
}

function SalesHistory({ onOpen }: { onOpen: (id: string) => void }) {
  const [sales, setSales] = useState<Sale[] | null>(null);
  const [filter, setFilter] = useState<PayStatus | 'all'>('all');
  const [paying, setPaying] = useState<Sale | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    const { data, error: e } = await supabase!.from('consignment_sales').select('*,consignments(consignment_number,reseller_name)').order('created_at', { ascending: false }).limit(300);
    if (e) setError(e.message);
    setSales((data ?? []) as unknown as Sale[]);
  }, []);
  useEffect(() => {
    void load();
  }, [load]);
  const visible = (sales ?? []).filter((s) => filter === 'all' || (!s.voided_at && s.payment_status === filter));
  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap gap-2">
        {(['all', 'pending', 'partial', 'paid'] as const).map((s) => (
          <button key={s} type="button" aria-pressed={filter === s} onClick={() => setFilter(s)} className={`${btn} ${filter === s ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}>
            {s === 'all' ? 'Semua' : PAY[s][0]}
          </button>
        ))}
      </div>
      <ErrorLine message={error} />
      {sales === null ? <BrandLoader label="Memuat setoran…" /> : visible.length === 0 && <p className="text-sm">Tidak ada setoran.</p>}
      <ul className="grid gap-4 lg:grid-cols-2">
        {visible.map((s) => (
          <SaleRow
            key={s.id}
            sale={s}
            onOpen={() => onOpen(s.consignment_id)}
            onPay={() => setPaying(s)}
            onVoid={() => void voidSale(s).then((e) => {
              setError(e);
              return load();
            })}
          />
        ))}
      </ul>
      {paying && (
        <PaymentForm
          sale={{ ...paying, remaining: paying.total_net_payable_to_store - paying.paid_amount }}
          onClose={() => setPaying(null)}
          onDone={() => {
            setPaying(null);
            void load();
          }}
        />
      )}
    </div>
  );
}

function ContractDetail({ id, prices, rules, onBack, onChanged }: { id: string; prices: SpecialPrice[]; rules: CommissionRule[]; onBack: () => void; onChanged: () => Promise<void> }) {
  const { can } = useAuth();
  const manage = can('resellers.manage');
  const [c, setC] = useState<Detail | null>(null);
  const [qrisMax, setQrisMax] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<'batch' | 'return' | 'sale' | null>(null);
  const [paying, setPaying] = useState<Sale | null>(null);

  const load = useCallback(async () => {
    const [detail, settings] = await Promise.all([
      supabase!
        .from('consignments')
        .select('*,consignment_batches(*,consignment_items(*)),consignment_sales(*),consignment_returns(*,consignment_return_items(quantity))')
        .eq('id', id)
        .maybeSingle(),
      supabase!.from('store_settings').select('qris_enabled,qris_max_amount').eq('id', 1).single(),
    ]);
    if (detail.error) return setError(detail.error.message);
    if (!detail.data) return setError('Konsinyasi tidak ditemukan.');
    setC(detail.data as unknown as Detail);
    setQrisMax(settings.data?.qris_enabled ? settings.data.qris_max_amount : null);
  }, [id]);
  useEffect(() => {
    void load();
  }, [load]);

  async function changed(message: string | null = null) {
    setForm(null);
    setPaying(null);
    setError(message);
    await Promise.all([load(), onChanged()]);
  }
  async function voidReturn(returnId: string, number: string) {
    const reason = window.prompt(`Alasan membatalkan retur ${number}? Barang kembali dihitung sebagai titipan.`);
    if (!reason) return;
    const { error: e } = await supabase!.rpc('void_consignment_return', { p_return_id: returnId, p_reason: reason });
    invalidateCache('catalog');
    await changed(e?.message);
  }
  async function changeDue(batchId: string, date: string) {
    if (!date) return;
    const { error: e } = await supabase!.rpc('set_consignment_due_date', { p_batch_id: batchId, p_due_date: date });
    await changed(e?.message);
  }

  const back = (
    <button type="button" onClick={onBack} className={`${btn} self-start`}>
      Kembali ke daftar
    </button>
  );
  if (!c) {
    return (
      <section className="flex flex-col gap-4">
        {back}
        <ErrorLine message={error} />
        {!error && <BrandLoader label="Memuat konsinyasi…" />}
      </section>
    );
  }
  const batches = [...c.consignment_batches].sort((a, b) => a.batch_number - b.batch_number);
  const items: StockItem[] = batches.flatMap((b) => [...b.consignment_items].sort((x, y) => x.line_no - y.line_no).map((i) => ({ ...i, batch_number: b.batch_number })));
  const left = items.reduce((s, i) => s + i.remaining_quantity, 0);
  const sales = [...c.consignment_sales].sort((a, b) => b.receipt_number.localeCompare(a.receipt_number));
  const owed = sales.reduce((s, x) => s + (x.voided_at ? 0 : x.total_net_payable_to_store - x.paid_amount), 0);

  return (
    <section className="flex flex-col gap-6">
      {back}
      <div>
        <h1 className="break-words text-2xl font-semibold">{c.reseller_name}</h1>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-mono">{c.consignment_number}</span>
          <Badge of={STATUS[c.status]} />
          <Badge of={PAY[c.payment_status]} />
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-4 text-sm md:grid-cols-4">
        {[
          ['Diskon kontrak', `${c.default_discount_percentage}%`],
          ['Nilai setor', formatRupiah(c.total_net_amount)],
          ['Sisa titipan', `${left} dari ${c.total_quantity} pcs`],
          ['Tagihan setoran', formatRupiah(owed)],
        ].map(([k, v]) => (
          <div key={k} className="rounded-2xl border border-line bg-cream p-4">
            <dt>{k}</dt>
            <dd className="font-mono font-semibold tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      {c.notes && <p className="break-words text-sm">Catatan: {c.notes}</p>}
      <ErrorLine message={error} />
      <div className="flex flex-wrap gap-2">
        {can('consignment.settle') && left > 0 && (
          <button type="button" onClick={() => setForm('sale')} className={`${btnPrimary}`}>
            Catat penjualan & setoran
          </button>
        )}
        {manage && left > 0 && (
          <button type="button" onClick={() => setForm('return')} className={`${btn}`}>
            Catat retur
          </button>
        )}
        {manage && (
          <button type="button" onClick={() => setForm('batch')} className={`${btnPrimary}`}>
            Tambah batch
          </button>
        )}
        <DocLink href={`/?csg_doc=${c.id}`}>Perjanjian (A4)</DocLink>
      </div>

      {batches.map((b) => (
        <section key={b.id} className="card-surface flex flex-col gap-4 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold">
              Batch {b.batch_number} <span className="font-mono text-xs">{b.batch_code}</span>
            </h2>
            <Badge of={STATUS[b.status]} />
          </div>
          <div className="flex flex-wrap items-end gap-4 text-sm">
            <p className="py-2">Dititip {formatDate(b.batch_date)}</p>
            {manage ? (
              <Labeled label={isLate(b) ? 'Jatuh tempo (lewat)' : 'Jatuh tempo'} className={isLate(b) ? 'text-red-700' : ''}>
                <input key={b.due_date} type="date" min={b.batch_date} defaultValue={b.due_date} onBlur={(e) => e.target.value !== b.due_date && void changeDue(b.id, e.target.value)} className={input} />
              </Labeled>
            ) : (
              <p className={`py-2 ${isLate(b) ? 'font-semibold text-red-700' : ''}`}>Jatuh tempo {formatDate(b.due_date)}</p>
            )}
            <DocLink href={`/?csg_doc=${c.id}&batch=${b.id}`}>Surat jalan (A4)</DocLink>
          </div>
          <ul className="flex flex-col divide-y divide-ink/20 text-sm">
            {items
              .filter((i) => i.batch_number === b.batch_number)
              .map((i) => (
                <li key={i.id} className="flex flex-wrap justify-between gap-x-4 gap-y-2 py-2">
                  <span className="min-w-0 break-words">
                    <strong>{itemName(i)}</strong>
                    <span className="block font-mono text-xs">
                      Eceran {formatRupiah(i.regular_price)} · setor {formatRupiah(i.settlement_price)}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    Titip {i.initial_quantity} · terjual {i.sold_quantity} · retur {i.returned_quantity} · <strong>sisa {i.remaining_quantity}</strong>
                  </span>
                </li>
              ))}
          </ul>
        </section>
      ))}

      {sales.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-bold">Setoran</h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {sales.map((s) => (
              <SaleRow key={s.id} sale={s} onPay={() => setPaying(s)} onVoid={() => void voidSale(s).then(changed)} />
            ))}
          </ul>
        </section>
      )}
      {c.consignment_returns.length > 0 && (
        <section className="flex flex-col gap-4">
          <h2 className="text-lg font-bold">Retur</h2>
          <ul className="grid gap-4 lg:grid-cols-2">
            {c.consignment_returns.map((r) => (
              <li key={r.id} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4 text-sm">
                <p>
                  <span className="font-mono text-xs font-semibold">{r.return_number}</span>
                  <span className="block">
                    {formatDate(r.return_date)} · {r.consignment_return_items.reduce((s, i) => s + i.quantity, 0)} pcs · {r.is_restocked ? 'masuk stok' : 'tidak masuk stok'}
                    {r.voided_at && ' · dibatalkan'}
                  </span>
                  {r.reason && <span className="block break-words">{r.reason}</span>}
                </p>
                <div className="flex flex-wrap gap-2">
                  <DocLink href={`/?csg_doc=${c.id}&retur=${r.id}`}>Berita retur (A4)</DocLink>
                  {manage && !r.voided_at && !r.consignment_sale_id && (
                    <button type="button" onClick={() => void voidReturn(r.id, r.return_number)} className={`${btnDanger}`}>
                      Batalkan
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {form === 'batch' && <BatchForm resellers={[]} prices={prices} contract={c} onClose={() => setForm(null)} onDone={() => void changed()} />}
      {form === 'return' && <ReturnForm consignmentId={c.id} items={items} onClose={() => setForm(null)} onDone={() => void changed()} />}
      {form === 'sale' && <SaleForm consignmentId={c.id} items={items} rules={rules.filter((r) => r.customer_id === c.customer_id)} qrisMax={qrisMax} onClose={() => setForm(null)} onDone={() => void changed()} />}
      {paying && <PaymentForm sale={{ ...paying, remaining: paying.total_net_payable_to_store - paying.paid_amount }} onClose={() => setPaying(null)} onDone={() => void changed()} />}
    </section>
  );
}
