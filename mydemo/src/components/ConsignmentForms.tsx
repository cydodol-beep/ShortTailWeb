import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { invalidateCache } from '../lib/cache';
import { commissionAmount, saleTotals, settlementPrice, soldFromBalance, type CommissionType } from '../lib/consignment';
import { formatRupiah } from '../lib/format';
import { PAYMENT_LABEL } from '../lib/orders';
import { supabase } from '../lib/supabase';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled, Modal, rpNumber } from './ui';
import { Spinner } from './BrandLoader';

// Formulir konsinyasi. Angka di layar hanya pratinjau; RPC di migrasi 0900 menghitung ulang.

export interface StockItem {
  id: string;
  product_name_snapshot: string;
  variant_name_snapshot: string | null;
  regular_price: number;
  settlement_price: number;
  initial_quantity: number;
  sold_quantity: number;
  returned_quantity: number;
  remaining_quantity: number;
  batch_number: number;
}
export interface CatalogEntry {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  price: number;
  stock: number;
}
export interface CommissionRule {
  id: string;
  customer_id: string;
  month: string | null;
  from_source: string;
  commission_type: CommissionType;
  commission_rate: number;
}
export interface SpecialPrice {
  id: string;
  customer_id: string;
  product_id: string;
  variant_id: string | null;
  special_price: number;
}

export const todayJakarta = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }).format(new Date());
const plusDays = (date: string, days: number) => new Date(Date.parse(date) + days * 86_400_000).toISOString().slice(0, 10);
const decimal = (value: string) => Number(value.replace(',', '.'));
export const itemName = (i: { product_name_snapshot: string; variant_name_snapshot: string | null }) =>
  i.product_name_snapshot + (i.variant_name_snapshot ? ` / ${i.variant_name_snapshot}` : '');
export const rateLabel = (type: CommissionType, rate: number) => (type === 'percent' ? `${rate}%` : `${formatRupiah(rate)} per pcs`);

export async function fetchConsignmentCatalog(): Promise<CatalogEntry[]> {
  const { data, error } = await supabase!
    .from('products')
    .select('id,name,base_price,stock_quantity,has_variants,product_variants(id,variant_name,price_adjustment,stock_quantity,is_active)')
    .eq('is_active', true)
    .order('name');
  if (error) throw error;
  return data.flatMap((p): CatalogEntry[] =>
    p.has_variants
      ? p.product_variants
          .filter((v) => v.is_active)
          .map((v) => ({ key: v.id, productId: p.id, variantId: v.id, name: `${p.name} / ${v.variant_name}`, price: p.base_price + v.price_adjustment, stock: v.stock_quantity }))
      : [{ key: p.id, productId: p.id, variantId: null, name: p.name, price: p.base_price, stock: p.stock_quantity }],
  );
}

/** Kirim ke RPC dengan kunci idempotensi yang sama selama formulir terbuka, jadi klik ganda aman. */
function useSubmit(onDone: (result: unknown) => void) {
  const key = useRef(crypto.randomUUID());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function submit(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase!.rpc(fn, { p_idempotency_key: key.current, ...args });
    setBusy(false);
    if (e) setError(e.message);
    else {
      invalidateCache('catalog'); // stok bisa berubah
      onDone(data);
    }
  }
  return { busy, error, submit };
}

const Sum = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => (
  <p className={`flex justify-between gap-4 ${strong ? 'text-lg font-bold' : 'text-sm'}`}>
    <span>{label}</span>
    <span className="font-mono tabular-nums">{formatRupiah(value)}</span>
  </p>
);

const Qty = ({ label, value, onChange, max }: { label: string; value: string; onChange: (v: string) => void; max?: number }) => (
  <Labeled label={label} className="min-w-0 flex-1">
    <input inputMode="numeric" value={value} onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))} placeholder={max === undefined ? undefined : `maks. ${max}`} className={input} />
  </Labeled>
);

// ---------------------------------------------------------------------------
// Kontrak baru atau batch tambahan
// ---------------------------------------------------------------------------
export function BatchForm({
  resellers,
  prices,
  contract,
  onClose,
  onDone,
}: {
  resellers: Array<{ id: string; name: string; phone: string | null }>;
  prices: SpecialPrice[];
  /** Diisi = batch tambahan. */
  contract?: { id: string; consignment_number: string; customer_id: string; default_discount_percentage: number };
  onClose: () => void;
  onDone: (consignmentId: string) => void;
}) {
  const today = todayJakarta();
  const [catalog, setCatalog] = useState<CatalogEntry[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [customer, setCustomer] = useState(contract?.customer_id ?? '');
  const [discount, setDiscount] = useState(String(contract?.default_discount_percentage ?? ''));
  const [date, setDate] = useState(today);
  const [due, setDue] = useState(plusDays(today, 30));
  const [notes, setNotes] = useState('');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Array<{ entry: CatalogEntry; qty: string; manual: string }>>([]);
  const { busy, error, submit } = useSubmit((id) => onDone(id as string));

  useEffect(() => {
    fetchConsignmentCatalog().then(setCatalog, (e: Error) => setLoadError(e.message));
  }, []);

  const contractDiscount = decimal(discount || '0');
  const priced = lines.map((l) => {
    const special = prices.find((p) => p.customer_id === customer && p.product_id === l.entry.productId && p.variant_id === l.entry.variantId);
    const manual = l.manual === '' ? null : decimal(l.manual);
    return { ...l, manualValue: manual, special: manual === null && !!special, settle: settlementPrice(l.entry.price, contractDiscount, special?.special_price ?? null, manual), quantity: Number(l.qty) || 0 };
  });
  const net = priced.reduce((s, l) => s + l.settle * l.quantity, 0);
  const retail = priced.reduce((s, l) => s + l.entry.price * l.quantity, 0);
  const validPercent = (n: number) => n >= 0 && n < 100;
  const over = priced.find((l) => l.quantity > l.entry.stock);
  const blocker = !customer
    ? 'Pilih reseller.'
    : !validPercent(contractDiscount) || priced.some((l) => l.manualValue !== null && !validPercent(l.manualValue))
      ? 'Diskon harus 0 sampai di bawah 100 persen.'
      : lines.length === 0
        ? 'Tambahkan barang.'
        : priced.some((l) => l.quantity < 1)
          ? 'Isi jumlah setiap barang.'
          : over
            ? `Stok ${over.entry.name} hanya ${over.entry.stock}.`
            : due < date
              ? 'Jatuh tempo tidak boleh sebelum tanggal titip.'
              : null;
  const found = search.trim().length < 2 ? [] : catalog.filter((c) => c.name.toLowerCase().includes(search.trim().toLowerCase()) && !lines.some((l) => l.entry.key === c.key)).slice(0, 8);
  const edit = (key: string, patch: Partial<{ qty: string; manual: string }>) => setLines(lines.map((l) => (l.entry.key === key ? { ...l, ...patch } : l)));

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (blocker) return;
    void submit('save_consignment_batch', {
      p_items: priced.map((l) => ({ product_id: l.entry.productId, variant_id: l.entry.variantId, quantity: l.quantity, discount_percentage: l.manualValue })),
      p_expected_net: net,
      p_batch_date: date,
      p_due_date: due,
      ...(contract ? { p_consignment_id: contract.id } : { p_customer_id: customer, p_default_discount: contractDiscount, p_notes: notes }),
    });
  }

  return (
    <Modal title={contract ? `Batch baru ${contract.consignment_number}` : 'Konsinyasi baru'} onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {!contract && (
          <>
            <Labeled label="Reseller">
              <select value={customer} onChange={(e) => setCustomer(e.target.value)} className={input}>
                <option value="">Pilih reseller</option>
                {resellers.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.name} {r.phone && `(${r.phone})`}
                  </option>
                ))}
              </select>
            </Labeled>
            {resellers.length === 0 && <p className="text-sm">Belum ada reseller. Tambahkan dulu di tab Reseller & harga.</p>}
            <Labeled label="Diskon kontrak dari harga eceran (%)">
              <input inputMode="decimal" value={discount} placeholder="0" onChange={(e) => setDiscount(e.target.value)} className={input} />
            </Labeled>
          </>
        )}
        <div className="flex gap-4">
          <Labeled label="Tanggal titip" className="min-w-0 flex-1">
            <input type="date" required max={today} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
          </Labeled>
          <Labeled label="Jatuh tempo" className="min-w-0 flex-1">
            <input type="date" required min={date} value={due} onChange={(e) => setDue(e.target.value)} className={input} />
          </Labeled>
        </div>
        <Labeled label="Cari barang (minimal 2 huruf)">
          <input value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
        </Labeled>
        {found.map((c) => (
          <button
            key={c.key}
            type="button"
            disabled={c.stock < 1}
            onClick={() => {
              setLines([...lines, { entry: c, qty: '1', manual: '' }]);
              setSearch('');
            }}
            className={`${btn} justify-between gap-4 py-2 text-left`}
          >
            <span className="min-w-0 break-words">{c.name}</span>
            <span className="shrink-0 font-mono text-xs">{c.stock < 1 ? 'Habis' : `${formatRupiah(c.price)} · stok ${c.stock}`}</span>
          </button>
        ))}
        {priced.map((l) => (
          <div key={l.entry.key} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4">
            <div className="flex items-start justify-between gap-2 text-sm">
              <p className="min-w-0 break-words">
                <strong>{l.entry.name}</strong>
                <span className="block font-mono text-xs">
                  Eceran {formatRupiah(l.entry.price)} · setor {formatRupiah(l.settle)}
                  {l.special && ' (harga khusus)'}
                </span>
              </p>
              <button type="button" aria-label={`Hapus ${l.entry.name}`} onClick={() => setLines(lines.filter((x) => x.entry.key !== l.entry.key))} className={`${btnDanger} w-12`}>
                ✕
              </button>
            </div>
            <div className="flex gap-4">
              <Qty label={`Jumlah (stok ${l.entry.stock})`} value={l.qty} onChange={(qty) => edit(l.entry.key, { qty })} />
              <Labeled label="Diskon lain (%)" className="min-w-0 flex-1">
                <input inputMode="decimal" value={l.manual} placeholder="otomatis" onChange={(e) => edit(l.entry.key, { manual: e.target.value })} className={input} />
              </Labeled>
            </div>
          </div>
        ))}
        {!contract && (
          <Labeled label="Catatan (hanya terlihat oleh admin)">
            <textarea value={notes} maxLength={1000} rows={2} onChange={(e) => setNotes(e.target.value)} className={`${input} py-2`} />
          </Labeled>
        )}
        <div>
          <Sum label="Nilai eceran" value={retail} />
          <Sum label="Nilai setor ke toko" value={net} strong />
        </div>
        <ErrorLine message={error ?? loadError} />
        {blocker && <p className="text-sm">{blocker}</p>}
        <button type="submit" disabled={busy || blocker !== null} className={`${btnPrimary}`}>
          {busy && <Spinner />}
          {busy ? 'Menyimpan…' : 'Simpan dan kurangi stok gudang'}
        </button>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------------
// Retur tanpa setoran
// ---------------------------------------------------------------------------
export function ReturnForm({ consignmentId, items, onClose, onDone }: { consignmentId: string; items: StockItem[]; onClose: () => void; onDone: () => void }) {
  const [qty, setQty] = useState<Record<string, string>>({});
  const [date, setDate] = useState(todayJakarta());
  const [restock, setRestock] = useState(true);
  const [reason, setReason] = useState('');
  const { busy, error, submit } = useSubmit(onDone);
  const open = items.filter((i) => i.remaining_quantity > 0);
  const chosen = open.map((i) => ({ item: i, quantity: Number(qty[i.id]) || 0 })).filter((x) => x.quantity > 0);
  const over = chosen.some((x) => x.quantity > x.item.remaining_quantity);

  return (
    <Modal title="Catat retur" onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit('record_consignment_return', {
            p_consignment_id: consignmentId,
            p_items: chosen.map((x) => ({ item_id: x.item.id, quantity: x.quantity })),
            p_return_date: date,
            p_restock: restock,
            p_reason: reason,
          });
        }}
        className="flex flex-col gap-4"
      >
        <Labeled label="Tanggal retur">
          <input type="date" required max={todayJakarta()} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
        </Labeled>
        {open.map((i) => (
          <div key={i.id} className="flex items-end gap-4">
            <p className="min-w-0 flex-1 break-words text-sm">
              <strong>{itemName(i)}</strong>
              <span className="block text-ink-muted">Batch {i.batch_number}</span>
            </p>
            <div className="w-32">
              <Qty label={`Sisa ${i.remaining_quantity}`} value={qty[i.id] ?? ''} onChange={(v) => setQty({ ...qty, [i.id]: v })} />
            </div>
          </div>
        ))}
        <RestockChoice value={restock} onChange={setRestock} />
        <Labeled label="Alasan (tampil di dokumen retur)">
          <input value={reason} maxLength={300} onChange={(e) => setReason(e.target.value)} className={input} />
        </Labeled>
        <ErrorLine message={error} />
        {over && <p className="text-sm">Jumlah retur melebihi sisa titipan.</p>}
        <button type="submit" disabled={busy || chosen.length === 0 || over} className={`${btnPrimary}`}>
          {busy && <Spinner />}
          {busy ? 'Menyimpan…' : 'Simpan retur'}
        </button>
      </form>
    </Modal>
  );
}

function RestockChoice({ value, onChange }: { value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="flex min-h-12 items-center gap-2 text-sm">
      <input type="checkbox" checked={value} onChange={(e) => onChange(e.target.checked)} className="size-5" />
      Barang retur layak jual, masukkan lagi ke stok gudang
    </label>
  );
}

// ---------------------------------------------------------------------------
// Penjualan dan setoran: jumlah terjual langsung, atau Stock Balance Mode
// ---------------------------------------------------------------------------
interface CommissionRow {
  key: string;
  source: string;
  type: CommissionType;
  rate: string;
  itemId: string; // 'all' = semua barang yang terjual
  qty: string;
}

export function SaleForm({
  consignmentId,
  items,
  rules,
  qrisMax,
  onClose,
  onDone,
}: {
  consignmentId: string;
  items: StockItem[];
  rules: CommissionRule[];
  /** null = QRIS tidak aktif */
  qrisMax: number | null;
  onClose: () => void;
  onDone: (saleId: string) => void;
}) {
  const [stockMode, setStockMode] = useState(false);
  const [date, setDate] = useState(todayJakarta());
  const [sold, setSold] = useState<Record<string, string>>({});
  const [returned, setReturned] = useState<Record<string, string>>({});
  const [ending, setEnding] = useState<Record<string, string>>({});
  const [restock, setRestock] = useState(true);
  const [rows, setRows] = useState<CommissionRow[]>([]);
  const [method, setMethod] = useState<'cash' | 'bank_transfer' | 'qris'>('cash');
  const [paidInput, setPaidInput] = useState<string | null>(null);
  const [notes, setNotes] = useState('');
  const { busy, error, submit } = useSubmit((id) => onDone(id as string));

  const open = items.filter((i) => i.remaining_quantity > 0);
  const lines = open
    .filter((i) => (stockMode ? (ending[i.id] ?? '') !== '' : Number(sold[i.id]) > 0))
    .map((i) => {
      const back = stockMode ? Number(returned[i.id]) || 0 : 0;
      const end = Number(ending[i.id]) || 0;
      return { item: i, returned: back, ending: end, sold: stockMode ? soldFromBalance(i.remaining_quantity, back, end) : Number(sold[i.id]), regularPrice: i.regular_price, settlementPrice: i.settlement_price };
    });
  const badLine = lines.find((l) => l.sold < 0 || l.sold > l.item.remaining_quantity);
  const soldLines = lines.filter((l) => l.sold > 0);

  // Tarif bulan tertentu mengalahkan tarif "setiap bulan" untuk sumber yang sama.
  const month = `${date.slice(0, 7)}-01`;
  const activeRules = useMemo(
    () => rules.filter((r) => r.month === month || (r.month === null && !rules.some((x) => x.month === month && x.from_source === r.from_source))),
    [rules, month],
  );
  const commissions = rows.flatMap((r) =>
    soldLines
      .filter((l) => r.itemId === 'all' || l.item.id === r.itemId)
      .map((l) => {
        const quantity = r.itemId === 'all' ? l.sold : Number(r.qty) || 0;
        const rate = decimal(r.rate || '0');
        return { item_id: l.item.id, source_name: r.source.trim(), commission_type: r.type, commission_rate: rate, quantity, amount: commissionAmount(r.type, rate, l.item.regular_price, quantity) };
      }),
  );
  const badCommission =
    commissions.some((c) => c.source_name.length < 2 || !(c.commission_rate > 0) || (c.commission_type === 'percent' && c.commission_rate > 100) || c.quantity < 1) ||
    rows.some((r) => r.itemId !== 'all' && !soldLines.some((l) => l.item.id === r.itemId));
  const overCommission = soldLines.some((l) => {
    const own = commissions.filter((c) => c.item_id === l.item.id);
    return own.reduce((s, c) => s + c.quantity, 0) > l.sold || own.reduce((s, c) => s + c.amount, 0) > l.settlementPrice * l.sold;
  });
  const totals = saleTotals(soldLines, commissions.map((c) => c.amount));
  const paid = paidInput === null ? totals.net : rpNumber(paidInput);
  const qrisOk = qrisMax !== null && totals.net <= qrisMax;
  const blocker = badLine
    ? `Jumlah ${itemName(badLine.item)} tidak cocok dengan sisa ${badLine.item.remaining_quantity}.`
    : soldLines.length === 0
      ? stockMode
        ? 'Isi stok akhir. Harus ada barang yang terjual.'
        : 'Isi jumlah yang terjual.'
      : badCommission
        ? 'Lengkapi komisi: sumber, tarif, barang, dan jumlah.'
        : overCommission
          ? 'Komisi melebihi jumlah terjual atau nilai setor barangnya.'
          : paid > totals.net
            ? 'Uang diterima melebihi total setoran.'
            : method === 'qris' && !qrisOk
              ? 'QRIS tidak berlaku untuk total ini.'
              : null;
  const editRow = (key: string, patch: Partial<CommissionRow>) => setRows(rows.map((r) => (r.key === key ? { ...r, ...patch } : r)));
  const addRow = (rule?: CommissionRule) =>
    setRows([...rows, { key: crypto.randomUUID(), source: rule?.from_source ?? '', type: rule?.commission_type ?? 'percent', rate: rule ? String(rule.commission_rate) : '', itemId: 'all', qty: '' }]);

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (blocker) return;
    void submit('record_consignment_sale', {
      p_consignment_id: consignmentId,
      p_items: lines.map((l) => ({
        item_id: l.item.id,
        opening: l.item.remaining_quantity,
        returned: l.returned,
        ...(stockMode ? { ending: l.ending } : { sold: l.sold }),
      })),
      p_expected_total: totals.net,
      p_sale_date: date,
      p_payment_method: method,
      p_paid_amount: paid,
      p_stock_mode: stockMode,
      p_commissions: commissions.map(({ amount: _amount, ...c }) => c),
      p_restock: restock,
      p_notes: notes,
    });
  }

  return (
    <Modal title="Catat penjualan dan setoran" onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        <fieldset className="flex flex-col gap-2 text-sm">
          <legend className="mb-2 font-medium">Cara hitung</legend>
          <label className="flex min-h-12 items-center gap-2">
            <input type="radio" name="mode" checked={!stockMode} onChange={() => setStockMode(false)} className="size-5" />
            Isi jumlah terjual
          </label>
          <label className="flex min-h-12 items-center gap-2">
            <input type="radio" name="mode" checked={stockMode} onChange={() => setStockMode(true)} className="size-5" />
            Hitung dari sisa stok (awal − retur − akhir)
          </label>
        </fieldset>
        <Labeled label={stockMode ? 'Tanggal hitung stok' : 'Tanggal penjualan'}>
          <input type="date" required max={todayJakarta()} value={date} onChange={(e) => setDate(e.target.value)} className={input} />
        </Labeled>
        {open.map((i) => {
          const line = lines.find((l) => l.item.id === i.id);
          return (
            <div key={i.id} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4">
              <p className="break-words text-sm">
                <strong>{itemName(i)}</strong>
                <span className="block text-ink-muted">
                  Batch {i.batch_number} · sisa {i.remaining_quantity} · setor {formatRupiah(i.settlement_price)}
                </span>
              </p>
              {stockMode ? (
                <div className="flex items-end gap-2">
                  <Qty label="Retur" value={returned[i.id] ?? ''} onChange={(v) => setReturned({ ...returned, [i.id]: v })} />
                  <Qty label="Stok akhir" value={ending[i.id] ?? ''} onChange={(v) => setEnding({ ...ending, [i.id]: v })} />
                  <p className="flex-1 pb-2 text-sm">
                    Terjual
                    <strong className="block text-lg tabular-nums">{line ? line.sold : '–'}</strong>
                  </p>
                </div>
              ) : (
                <Qty label="Terjual" value={sold[i.id] ?? ''} max={i.remaining_quantity} onChange={(v) => setSold({ ...sold, [i.id]: v })} />
              )}
            </div>
          );
        })}
        {stockMode && <p className="text-sm">Barang yang stok akhirnya dikosongkan dianggap belum dihitung dan tidak ikut setoran ini.</p>}
        {lines.some((l) => l.returned > 0) && <RestockChoice value={restock} onChange={setRestock} />}

        <div className="flex flex-col gap-2">
          <h3 className="font-semibold">Komisi khusus</h3>
          <p className="text-sm">Komisi persen dihitung dari harga eceran.</p>
          <div className="flex flex-wrap gap-2">
            {activeRules.map((r) => (
              <button key={r.id} type="button" onClick={() => addRow(r)} className={`${btn}`}>
                + {r.from_source} {rateLabel(r.commission_type, r.commission_rate)}
              </button>
            ))}
            <button type="button" onClick={() => addRow()} className={`${btn}`}>
              + Komisi lain
            </button>
          </div>
          {rows.map((r) => (
            <div key={r.key} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4">
              <div className="flex gap-2">
                <Labeled label="Sumber" className="min-w-0 flex-1">
                  <input value={r.source} maxLength={60} placeholder="Shopee" onChange={(e) => editRow(r.key, { source: e.target.value })} className={input} />
                </Labeled>
                <button type="button" aria-label={`Hapus komisi ${r.source}`} onClick={() => setRows(rows.filter((x) => x.key !== r.key))} className={`${btnDanger} w-12 self-end`}>
                  ✕
                </button>
              </div>
              <div className="flex gap-2">
                <Labeled label="Jenis" className="min-w-0 flex-1">
                  <select value={r.type} onChange={(e) => editRow(r.key, { type: e.target.value as CommissionType })} className={input}>
                    <option value="percent">Persen</option>
                    <option value="amount">Rupiah per pcs</option>
                  </select>
                </Labeled>
                <Labeled label="Tarif" className="min-w-0 flex-1">
                  <input inputMode="decimal" value={r.rate} onChange={(e) => editRow(r.key, { rate: e.target.value })} className={input} />
                </Labeled>
              </div>
              <div className="flex gap-2">
                <Labeled label="Barang" className="min-w-0 flex-[2]">
                  <select value={r.itemId} onChange={(e) => editRow(r.key, { itemId: e.target.value })} className={input}>
                    <option value="all">Semua yang terjual</option>
                    {soldLines.map((l) => (
                      <option key={l.item.id} value={l.item.id}>
                        {itemName(l.item)} (batch {l.item.batch_number})
                      </option>
                    ))}
                  </select>
                </Labeled>
                {r.itemId !== 'all' && <Qty label="Pcs" value={r.qty} onChange={(qty) => editRow(r.key, { qty })} />}
              </div>
            </div>
          ))}
        </div>

        <div className="border-t-2 border-line pt-4">
          <Sum label="Nilai eceran" value={totals.retail} />
          <Sum label="Keuntungan reseller" value={-totals.profit} />
          <Sum label="Komisi khusus" value={-totals.commission} />
          <Sum label="Total setoran ke toko" value={totals.net} strong />
        </div>
        <div className="flex gap-4">
          <Labeled label="Metode bayar" className="min-w-0 flex-1">
            <select value={method} onChange={(e) => setMethod(e.target.value as typeof method)} className={input}>
              <option value="cash">{PAYMENT_LABEL.cash}</option>
              <option value="bank_transfer">{PAYMENT_LABEL.bank_transfer}</option>
              {qrisMax !== null && <option value="qris">{PAYMENT_LABEL.qris}</option>}
            </select>
          </Labeled>
          <Labeled label="Uang diterima (Rp)" className="min-w-0 flex-1">
            <input inputMode="numeric" value={paid.toLocaleString('id-ID')} onChange={(e) => setPaidInput(e.target.value)} className={input} />
          </Labeled>
        </div>
        {paid < totals.net && <p className="text-sm">Sisa {formatRupiah(totals.net - paid)} dicatat sebagai tagihan.</p>}
        <Labeled label="Catatan (hanya terlihat oleh admin)">
          <input value={notes} maxLength={1000} onChange={(e) => setNotes(e.target.value)} className={input} />
        </Labeled>
        <ErrorLine message={error} />
        {blocker && <p className="text-sm">{blocker}</p>}
        <button type="submit" disabled={busy || blocker !== null} className={`${btnPrimary}`}>
          {busy && <Spinner />}
          {busy ? 'Menyimpan…' : 'Simpan setoran'}
        </button>
      </form>
    </Modal>
  );
}

export function PaymentForm({ sale, onClose, onDone }: { sale: { id: string; receipt_number: string; remaining: number }; onClose: () => void; onDone: () => void }) {
  const [amount, setAmount] = useState(String(sale.remaining));
  const [method, setMethod] = useState('cash');
  const { busy, error, submit } = useSubmit(onDone);
  const value = rpNumber(amount);
  return (
    <Modal title={`Pembayaran ${sale.receipt_number}`} onClose={onClose}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void submit('record_consignment_payment', { p_sale_id: sale.id, p_amount: value, p_payment_method: method });
        }}
        className="flex flex-col gap-4"
      >
        <p>
          Sisa tagihan <strong>{formatRupiah(sale.remaining)}</strong>
        </p>
        <Labeled label="Jumlah diterima (Rp)">
          <input inputMode="numeric" value={value.toLocaleString('id-ID')} onChange={(e) => setAmount(e.target.value)} className={input} />
        </Labeled>
        <Labeled label="Metode bayar">
          <select value={method} onChange={(e) => setMethod(e.target.value)} className={input}>
            <option value="cash">{PAYMENT_LABEL.cash}</option>
            <option value="bank_transfer">{PAYMENT_LABEL.bank_transfer}</option>
            <option value="qris">{PAYMENT_LABEL.qris}</option>
          </select>
        </Labeled>
        <ErrorLine message={error} />
        <button type="submit" disabled={busy || value < 1 || value > sale.remaining} className={`${btnPrimary}`}>
          {busy && <Spinner />}
          {busy ? 'Menyimpan…' : 'Simpan pembayaran'}
        </button>
      </form>
    </Modal>
  );
}
