import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { PackingDialog } from '../components/PackingDialog';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled, Modal, rpNumber } from '../components/ui';
import { useAuth } from '../lib/auth';
import { invalidateCache } from '../lib/cache';
import { formatRupiah, isSameRecipient } from '../lib/format';
import {
  ageLabel,
  CANCELLABLE,
  EDITABLE,
  ORDER_STATUSES,
  PAYMENT_LABEL,
  RETURNABLE,
  STATUS_COLOR,
  STATUS_MOVES,
  type OrderStatus,
  type PaymentMethod,
} from '../lib/orders';
import { whatsappUrl } from '../lib/receipt';
import { supabase } from '../lib/supabase';
import { appPath } from '../seo/site';
import { BrandLoader, Spinner } from '../components/BrandLoader';

// Daftar pesanan: cari, filter, ubah status, pelunasan, batal, retur, hapus.
// Semua perubahan lewat RPC migrasi 0600; tombol di sini hanya mengikuti izin yang sama.

interface Order {
  id: string;
  custom_order_id: string;
  source: 'pos' | 'web';
  status: OrderStatus;
  recipient_name: string | null;
  recipient_phone: string | null;
  recipient_address: string | null;
  recipient_city: string | null;
  recipient_province: string | null;
  subtotal: number;
  discount_amount: number;
  tax_rate: number;
  tax_amount: number;
  shipping_fee: number;
  shipping_mode: 'pickup' | 'quote' | 'manual';
  shipping_method_name: string | null;
  shipping_quoted_fee: number | null;
  cod_fee: number;
  total_amount: number;
  paid_amount: number;
  remaining_balance: number;
  payment_method: PaymentMethod;
  stock_restored: boolean;
  close_reason: string | null;
  notes: string | null;
  created_at: string;
}
interface Detail {
  items: Array<{ id: string; product_name_snapshot: string; variant_name_snapshot: string | null; quantity: number; price_at_purchase: number; discount_amount: number; line_total: number }>;
  payments: Array<{ id: string; payment_method: PaymentMethod; amount: number; payment_status: string; created_at: string }>;
  history: Array<{ id: string; to_status: string; created_at: string }>;
}
type Dialog = { kind: 'pay' | 'cancelled' | 'Retur' | 'delete'; order: Order };

const PAGE = 25;
const when = new Intl.DateTimeFormat('id-ID', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Jakarta' });
const stamp = (iso: string) => when.format(new Date(iso)).replace(/,? pukul |, /, ' · ');
const dayStart = (day: string) => new Date(`${day}T00:00:00+07:00`);
const isOpen = (o: Order) => o.status !== 'cancelled' && o.status !== 'Retur';

export function AdminOrders() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const search = params.get('q') ?? '';
  const status = params.get('status') ?? '';
  const from = params.get('dari') ?? '';
  const to = params.get('sampai') ?? '';
  const page = Math.max(1, Number(params.get('hal')) || 1);

  const [searchText, setSearchText] = useState(search);
  const [orders, setOrders] = useState<Order[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [version, setVersion] = useState(0);
  const [packing, setPacking] = useState<Order | null>(null);
  const [selected, setSelected] = useState<Order[]>([]); // untuk packing gabungan
  const request = useRef(0);

  const setFilter = (change: Record<string, string>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries({ hal: '', ...change })) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    setParams(next, { replace: true });
  };

  const load = useCallback(async () => {
    if (!supabase) return;
    const mine = ++request.current;
    setLoading(true);
    const start = from ? dayStart(from).toISOString() : null;
    const end = to ? new Date(dayStart(to).getTime() + 86_400_000).toISOString() : null;
    let query = supabase.from('orders').select('*', { count: 'exact' }).order('created_at', { ascending: false });
    if (status) query = query.eq('status', status);
    if (start) query = query.gte('created_at', start);
    if (end) query = query.lt('created_at', end);
    const term = search.replace(/[,()*%\\":]/g, ' ').trim();
    if (term) query = query.or(`custom_order_id.ilike.%${term}%,recipient_name.ilike.%${term}%`);

    const [list, summary] = await Promise.all([
      query.range((page - 1) * PAGE, page * PAGE - 1),
      supabase.rpc('order_status_counts', { p_from: start, p_to: end }),
    ]);
    if (mine !== request.current) return; // sudah ada permintaan yang lebih baru
    setLoading(false);
    const e = list.error ?? summary.error;
    setError(e?.message ?? null);
    if (e) return;
    setOrders(list.data as Order[]);
    setTotal(list.count ?? 0);
    setCounts(Object.fromEntries((summary.data as Array<{ status_name: string; order_count: number }>).map((c) => [c.status_name, Number(c.order_count)])));
    setVersion((v) => v + 1);
  }, [search, status, from, to, page]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!supabase) return null;
  const db = supabase;

  async function onStatus(o: Order, next: string) {
    setBusyId(o.id);
    const { error: e } = await db.rpc('set_order_status', { p_order_id: o.id, p_status: next });
    setBusyId(null);
    if (e) setError(e.message);
    else await load();
  }

  const sum = Object.values(counts).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const combineProblem =
    selected.length < 2
      ? 'Pilih minimal dua pesanan.'
      : isSameRecipient(selected.map((o) => ({ name: o.recipient_name, phone: o.recipient_phone })))
        ? null
        : 'Nama dan telepon pelanggan harus sama.';

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">Pesanan</h1>
        {can('pos.access') && (
          <Link to="/admin/kasir" className={`${btnPrimary}`}>
            Pesanan baru
          </Link>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setFilter({ q: searchText.trim() });
        }}
        className="grid grid-cols-2 items-end gap-4 md:grid-cols-[1fr_auto_auto_auto]"
      >
        <Labeled label="Cari nomor pesanan atau nama" className="col-span-2 md:col-span-1">
          <input type="search" value={searchText} onChange={(e) => setSearchText(e.target.value)} className={input} />
        </Labeled>
        <Labeled label="Dari">
          <input type="date" value={from} max={to || undefined} onChange={(e) => setFilter({ dari: e.target.value })} className={input} />
        </Labeled>
        <Labeled label="Sampai">
          <input type="date" value={to} min={from || undefined} onChange={(e) => setFilter({ sampai: e.target.value })} className={input} />
        </Labeled>
        <button type="submit" className={`${btn} col-span-2 md:col-span-1`}>
          Cari
        </button>
      </form>

      <div className="flex gap-2 overflow-x-auto p-2" role="group" aria-label="Filter status">
        {['', ...ORDER_STATUSES].map((s) => {
          const n = s ? (counts[s] ?? 0) : sum;
          return (
            <button
              key={s}
              type="button"
              aria-pressed={status === s}
              onClick={() => setFilter({ status: s })}
              className={`min-h-14 min-w-28 shrink-0 rounded-lg border border-line p-2 text-left text-xs ${status === s ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}
            >
              <span className="flex justify-between gap-2 whitespace-nowrap">
                {s || 'Semua'} <strong className="font-mono">{n}</strong>
              </span>
              <span className="mt-2 block h-1.5 rounded bg-ink/10" aria-hidden>
                <span className="block h-full rounded bg-ink" style={{ width: `${sum ? (n / sum) * 100 : 0}%` }} />
              </span>
            </button>
          );
        })}
      </div>

      <ErrorLine message={error} />
      {loading && orders.length === 0 && <BrandLoader label="Memuat pesanan…" />}
      {!loading && !error && orders.length === 0 && (
        <p className="rounded-2xl border border-line bg-cream p-4 text-sm">{search || status || from || to ? 'Tidak ada pesanan yang cocok dengan filter.' : 'Belum ada pesanan.'}</p>
      )}

      <ul className={`flex flex-col gap-4 ${loading ? 'opacity-60' : ''}`}>
        {orders.map((o) => {
          const moves = can('orders.update_status') ? (STATUS_MOVES[o.status] ?? []) : [];
          return (
            <li key={o.id} className="card-surface flex flex-col gap-4 p-4 md:p-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <p className="font-mono font-semibold">
                    {isOpen(o) && (
                      <input
                        type="checkbox"
                        aria-label={`Pilih ${o.custom_order_id} untuk packing gabungan`}
                        checked={selected.some((s) => s.id === o.id)}
                        onChange={(e) => setSelected((prev) => (e.target.checked ? [...prev, o] : prev.filter((s) => s.id !== o.id)))}
                        className="mr-2 size-5 align-middle"
                      />
                    )}
                    {o.custom_order_id}
                    <span className="ml-2 rounded border border-line px-2 text-xs font-normal">{o.source === 'web' ? 'WebStore' : 'POS'}</span>
                  </p>
                  <p className="text-sm">{o.recipient_name ?? 'Pembeli umum'}</p>
                  <p className="font-mono text-xs text-ink-muted">{stamp(o.created_at)}</p>
                  <p className={`font-mono text-xs ${CANCELLABLE.includes(o.status) ? 'urgent-blink font-semibold text-[#DC2626]' : 'text-ink-muted'}`}>{ageLabel(o.created_at)}</p>
                </div>
                <div className="flex flex-col items-end gap-2">
                  <p className="font-mono text-lg font-bold tabular-nums">{formatRupiah(o.total_amount)}</p>
                  {isOpen(o) && o.remaining_balance > 0 && (
                    <p className="text-right text-xs">
                      Dibayar {formatRupiah(o.paid_amount)}
                      <br />
                      <strong>Sisa {formatRupiah(o.remaining_balance)}</strong>
                    </p>
                  )}
                  {moves.length > 0 ? (
                    <select
                      aria-label={`Status ${o.custom_order_id}`}
                      value={o.status}
                      disabled={busyId === o.id}
                      onChange={(e) => void onStatus(o, e.target.value)}
                      className={`min-h-12 rounded-lg border border-line px-2 text-sm font-semibold ${STATUS_COLOR[o.status]}`}
                    >
                      {[o.status, ...moves].map((s) => (
                        <option key={s} value={s} className="bg-white text-ink">
                          {s}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <span className={`rounded-lg border border-line px-2 py-2 text-sm font-semibold ${STATUS_COLOR[o.status]}`}>{o.status}</span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                {isOpen(o) && o.remaining_balance > 0 && can('pos.checkout') && (
                  <button type="button" onClick={() => setDialog({ kind: 'pay', order: o })} className={`${btnPrimary}`}>
                    Pelunasan
                  </button>
                )}
                {isOpen(o) && (
                  <button type="button" onClick={() => setPacking(o)} className={`${btn}`}>
                    Packing
                  </button>
                )}
                {EDITABLE.includes(o.status) && can('pos.access') && can('pos.checkout') && can('orders.update_status') && (
                  <Link to={`/admin/kasir?edit=${o.id}`} className={`${btn}`}>
                    Ubah
                  </Link>
                )}
                {can('pos.access') && (
                  <Link to={`/admin/kasir?repeat=${o.id}`} className={`${btn}`}>
                    Ulangi
                  </Link>
                )}
                {CANCELLABLE.includes(o.status) && can('orders.cancel') && (
                  <button type="button" onClick={() => setDialog({ kind: 'cancelled', order: o })} className={`${btn}`}>
                    Batalkan
                  </button>
                )}
                {RETURNABLE.includes(o.status) && can('orders.refund') && (
                  <button type="button" onClick={() => setDialog({ kind: 'Retur', order: o })} className={`${btn}`}>
                    Retur
                  </button>
                )}
                {can('orders.delete') && (o.paid_amount === 0 || can('orders.refund')) && (
                  <button type="button" onClick={() => setDialog({ kind: 'delete', order: o })} className={`${btnDanger}`}>
                    Hapus
                  </button>
                )}
              </div>
              <nav aria-label={`Dokumen ${o.custom_order_id}`} className="flex flex-wrap gap-x-6 text-sm font-semibold underline">
                {[
                  ['E-struk', appPath(`/?receipt=${o.id}`)],
                  ['Invoice', appPath(`/admin/cetak/invoice?ids=${o.id}`)],
                  ...(isOpen(o) ? [['Packing list', appPath(`/admin/cetak/packing?ids=${o.id}`)]] : []),
                  ['Kirim struk via WhatsApp', whatsappUrl(o.id, o.custom_order_id, o.recipient_phone)],
                ].map(([label, href]) => (
                  <a key={label} href={href} target="_blank" rel="noreferrer" className="inline-flex min-h-12 items-center">
                    {label}
                  </a>
                ))}
              </nav>
              <OrderDetail order={o} version={version} />
            </li>
          );
        })}
      </ul>

      {pages > 1 && (
        <nav aria-label="Halaman" className="flex items-center justify-center gap-4 text-sm">
          <button type="button" disabled={page <= 1} onClick={() => setFilter({ hal: String(page - 1) })} className={`${btn}`}>
            Sebelumnya
          </button>
          <span>
            {page} dari {pages}
          </span>
          <button type="button" disabled={page >= pages} onClick={() => setFilter({ hal: String(page + 1) })} className={`${btn}`}>
            Berikutnya
          </button>
        </nav>
      )}

      {selected.length > 0 && (
        <div className="sticky bottom-3 z-10 flex flex-wrap items-center gap-4 rounded-lg border border-line bg-gold-soft p-4 shadow-[3px_3px_0_var(--color-ink)]">
          <p className="text-sm font-semibold">
            {selected.length} dipilih{combineProblem && <span className="block font-normal">{combineProblem}</span>}
          </p>
          {!combineProblem && (
            <a href={appPath(`/admin/cetak/gabungan?ids=${selected.map((o) => o.id).join(',')}`)} target="_blank" rel="noreferrer" className={`${btn}`}>
              Packing gabungan
            </a>
          )}
          <button type="button" onClick={() => setSelected([])} className={`${btn} ml-auto`}>
            Kosongkan
          </button>
        </div>
      )}

      {packing && (
        <PackingDialog
          orderId={packing.id}
          number={packing.custom_order_id}
          canEdit={can('orders.update_status')}
          onClose={() => setPacking(null)}
          onChanged={() => void load()}
        />
      )}

      {dialog && (
        <ActionDialog
          dialog={dialog}
          onClose={() => setDialog(null)}
          onDone={() => {
            setDialog(null);
            invalidateCache('catalog'); // stok bisa berubah
            void load();
          }}
        />
      )}
    </section>
  );
}

function OrderDetail({ order, version }: { order: Order; version: number }) {
  const [open, setOpen] = useState(false);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !supabase) return;
    let active = true;
    const db = supabase;
    void Promise.all([
      db.from('order_items').select('id,product_name_snapshot,variant_name_snapshot,quantity,price_at_purchase,discount_amount,line_total').eq('order_id', order.id).order('line_no'),
      db.from('order_payments').select('id,payment_method,amount,payment_status,created_at').eq('order_id', order.id).order('created_at'),
      db.from('order_status_history').select('id,to_status,created_at').eq('order_id', order.id).order('created_at'),
    ]).then(([items, payments, history]) => {
      if (!active) return;
      const e = items.error ?? payments.error ?? history.error;
      setError(e?.message ?? null);
      if (!e) setDetail({ items: items.data, payments: payments.data, history: history.data } as Detail);
    });
    return () => {
      active = false;
    };
  }, [open, order.id, version]);

  const address = [order.recipient_address, order.recipient_city, order.recipient_province].filter(Boolean).join(', ');
  return (
    <details onToggle={(e) => setOpen(e.currentTarget.open)} className="border-t-2 border-line">
      <summary className="min-h-12 cursor-pointer py-4 text-sm font-semibold">Detail</summary>
      <ErrorLine message={error} />
      {!detail && !error && <BrandLoader label="Memuat detail…" />}
      {detail && (
        <div className="grid gap-4 text-sm md:grid-cols-2">
          <div className="flex flex-col gap-2">
            {detail.items.map((i) => (
              <p key={i.id} className="flex justify-between gap-4">
                <span>
                  {i.quantity} × {i.product_name_snapshot}
                  {i.variant_name_snapshot && ` / ${i.variant_name_snapshot}`}
                  {i.discount_amount > 0 && <span className="block text-xs text-ink-muted">diskon {formatRupiah(i.discount_amount)}</span>}
                </span>
                <span className="font-mono tabular-nums">{formatRupiah(i.line_total)}</span>
              </p>
            ))}
            <p className="mt-2 flex justify-between border-t border-line pt-2">
              <span>Subtotal</span>
              <span className="font-mono">{formatRupiah(order.subtotal)}</span>
            </p>
            {order.discount_amount > 0 && (
              <p className="flex justify-between">
                <span>Total diskon</span>
                <span className="font-mono">{formatRupiah(-order.discount_amount)}</span>
              </p>
            )}
            {order.tax_amount > 0 && (
              <p className="flex justify-between">
                <span>PPN {order.tax_rate}%</span>
                <span className="font-mono">{formatRupiah(order.tax_amount)}</span>
              </p>
            )}
            {order.shipping_mode !== 'pickup' && (
              <p className="flex justify-between gap-4">
                <span>
                  Ongkir {order.shipping_method_name}
                  {order.shipping_mode === 'manual' && (
                    <span className="block text-xs text-ink-muted">
                      manual{order.shipping_quoted_fee !== null && `, tarif sistem ${formatRupiah(order.shipping_quoted_fee)}`}
                    </span>
                  )}
                </span>
                <span className="font-mono">{formatRupiah(order.shipping_fee)}</span>
              </p>
            )}
            {order.cod_fee > 0 && (
              <p className="flex justify-between">
                <span>Biaya COD</span>
                <span className="font-mono">{formatRupiah(order.cod_fee)}</span>
              </p>
            )}
          </div>
          <div className="flex flex-col gap-2">
            {(order.recipient_phone || address) && (
              <p>
                {order.recipient_phone && <span className="block font-mono">{order.recipient_phone}</span>}
                {address}
              </p>
            )}
            {order.notes && <p className="whitespace-pre-wrap">Catatan: {order.notes}</p>}
            {order.close_reason && (
              <p>
                Alasan: {order.close_reason}. Stok {order.stock_restored ? 'sudah' : 'tidak'} dikembalikan.
              </p>
            )}
            <div>
              <p className="font-semibold">Pembayaran</p>
              {detail.payments.length === 0 && <p>Belum ada.</p>}
              {detail.payments.map((p) => (
                <p key={p.id}>
                  {stamp(p.created_at)} · {p.payment_status === 'refunded' ? 'Dikembalikan' : PAYMENT_LABEL[p.payment_method]} <span className="font-mono">{formatRupiah(p.amount)}</span>
                </p>
              ))}
            </div>
            <div>
              <p className="font-semibold">Riwayat status</p>
              {detail.history.map((h) => (
                <p key={h.id}>
                  {stamp(h.created_at)} · {h.to_status}
                </p>
              ))}
            </div>
          </div>
        </div>
      )}
    </details>
  );
}

function ActionDialog({ dialog, onClose, onDone }: { dialog: Dialog; onClose: () => void; onDone: () => void }) {
  const { can } = useAuth();
  const { kind, order } = dialog;
  const [amount, setAmount] = useState(String(order.remaining_balance));
  const [method, setMethod] = useState<PaymentMethod>(order.payment_method === 'cod' ? 'cash' : order.payment_method);
  const [restore, setRestore] = useState(!order.stock_restored);
  const [refund, setRefund] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID()); // satu dialog = satu pembayaran, walau tombol diklik ulang

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase || busy) return;
    setBusy(true);
    setError(null);
    const { error: e } =
      kind === 'pay'
        ? await supabase.rpc('record_order_payment', { p_idempotency_key: key.current, p_order_id: order.id, p_amount: rpNumber(amount), p_payment_method: method })
        : kind === 'delete'
          ? await supabase.rpc('delete_order', { p_order_id: order.id, p_restore_stock: restore, p_reason: reason })
          : await supabase.rpc('close_order', { p_order_id: order.id, p_status: kind, p_restore_stock: restore, p_refund: refund, p_reason: reason });
    setBusy(false);
    if (e) setError(e.message);
    else onDone();
  }

  const title = { pay: 'Pelunasan', cancelled: 'Batalkan', Retur: 'Retur', delete: 'Hapus permanen' }[kind];
  return (
    <Modal title={`${title} ${order.custom_order_id}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {kind === 'pay' ? (
          <>
            <p className="text-sm">
              Sisa tagihan <strong className="font-mono">{formatRupiah(order.remaining_balance)}</strong>
            </p>
            <Labeled label="Jumlah diterima (Rp)">
              <input required inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value.replace(/\D/g, ''))} className={input} />
            </Labeled>
            <Labeled label="Metode">
              <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)} className={input}>
                {(['cash', 'bank_transfer', 'qris'] as const).map((m) => (
                  <option key={m} value={m}>
                    {PAYMENT_LABEL[m]}
                  </option>
                ))}
              </select>
            </Labeled>
          </>
        ) : (
          <>
            {kind === 'delete' && <p className="text-sm">Pesanan, item, dan catatan pembayarannya hilang permanen. Untuk menyimpan riwayat, pakai Batalkan.</p>}
            {order.stock_restored ? (
              <p className="text-sm">Stok pesanan ini sudah dikembalikan sebelumnya.</p>
            ) : (
              <label className="flex min-h-12 items-center gap-2 text-sm">
                <input type="checkbox" checked={restore} onChange={(e) => setRestore(e.target.checked)} />
                Kembalikan barang ke stok
              </label>
            )}
            {kind !== 'delete' && order.paid_amount > 0 && (
              <label className="flex min-h-12 items-center gap-2 text-sm">
                <input type="checkbox" checked={refund} disabled={!can('orders.refund')} onChange={(e) => setRefund(e.target.checked)} />
                Catat pengembalian uang {formatRupiah(order.paid_amount)} (tunai)
              </label>
            )}
            <Labeled label="Alasan">
              <input required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
            </Labeled>
          </>
        )}
        <ErrorLine message={error} />
        <button type="submit" disabled={busy} className={`${btn} ${kind === 'pay' ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : 'border-red-600 bg-gradient-to-r from-red-600 to-red-700 text-white'}`}>
          {busy && <Spinner />}
          {busy ? 'Memproses…' : kind === 'pay' ? 'Catat pembayaran' : title}
        </button>
      </form>
    </Modal>
  );
}
