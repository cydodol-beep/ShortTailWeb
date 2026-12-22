import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router';
import { ApprovalRequest } from '../components/DiscountApprovals';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled, Modal, rpNumber } from '../components/ui';
import { useAuth } from '../lib/auth';
import { CACHE_TTL, cachedFetch, invalidateCache } from '../lib/cache';
import { formatRupiah } from '../lib/format';
import { EDITABLE, PAYMENT_LABEL, type OrderStatus, type PaymentMethod } from '../lib/orders';
import { discountNeedsApproval, lineDiscount, lineGross, parseTiers, percentOf, priceCart, type DiscountType } from '../lib/pricing';
import { fetchReceipt } from '../lib/receipt';
import { supabase } from '../lib/supabase';
import { appPath } from '../seo/site';
import { BrandLoader, Spinner } from '../components/BrandLoader';

// Kasir: checkout baru, ubah pesanan (?edit=id), dan ulangi pesanan (?repeat=id).
// Angka di layar hanya pratinjau. pos_save_order menghitung ulang dan menolak jika totalnya berbeda.

interface Variant {
  id: string;
  variant_name: string;
  sku: string | null;
  price_adjustment: number;
  stock_quantity: number;
  weight_grams: number | null;
  is_active: boolean;
}
interface Product {
  id: string;
  name: string;
  sku: string | null;
  category_id: string | null;
  base_price: number;
  stock_quantity: number;
  unit_weight_grams: number | null;
  has_variants: boolean;
  main_image_url: string | null;
  product_variants: Variant[];
}
interface Settings {
  enable_cod: boolean;
  cod_fee: number;
  bank_transfer_enabled: boolean;
  bank_name: string | null;
  bank_account_number: string | null;
  bank_account_name: string | null;
  qris_enabled: boolean;
  qris_max_amount: number;
  qris_image_url: string | null;
  tax_rate: number;
  discount_approval_percent?: number; // ada setelah migrasi 0800
}
interface Named {
  id: string;
  name: string;
}
interface Customer extends Named {
  phone: string | null;
  address: string | null;
  city: string | null;
  province: string | null;
  is_reseller: boolean;
}
interface Destination {
  dest_province_code: string;
  dest_province_name: string;
  dest_city_code: string | null;
  dest_city_name: string | null;
}
interface Line {
  key: string;
  productId: string;
  variantId: string | null;
  name: string;
  variantName: string | null;
  price: number;
  weight: number;
  quantity: number;
  discountType: DiscountType;
  discountValue: number;
  orderItemId: string | null;
}
interface SavedOrder {
  id: string;
  custom_order_id: string;
  status: OrderStatus;
  total_amount: number;
  paid_amount: number;
  remaining_balance: number;
  payment_method: PaymentMethod;
}
interface EditTarget {
  id: string;
  number: string;
  updatedAt: string;
  paid: number;
  /** Pesanan lama memakai tarif PPN saat dibuat. */
  taxRate: number;
  subtotal: number;
  discount: number;
  /** Jumlah lama per produk/varian: sudah dipotong dari stok, jadi masih boleh dipakai. */
  reserved: Record<string, number>;
}

const TIER_PRESETS = ['10%', '20%', '25% + 5%', '70% + 20%'];
const REASONS = ['Barang masuk', 'Koreksi hitung fisik', 'Barang rusak'];
const emptyRecipient = { name: '', phone: '', address: '', city: '', province: '' };
const skuKey = (productId: string, variantId: string | null) => variantId ?? productId;

async function fetchCatalog() {
  const [products, categories] = await Promise.all([
    supabase!
      .from('products')
      .select(
        'id,name,sku,category_id,base_price,stock_quantity,unit_weight_grams,has_variants,main_image_url,product_variants(id,variant_name,sku,price_adjustment,stock_quantity,weight_grams,is_active)',
      )
      .eq('is_active', true)
      .order('name'),
    supabase!.from('categories').select('id,name').eq('is_active', true).order('sort_order'),
  ]);
  if (products.error) throw products.error;
  if (categories.error) throw categories.error;
  return {
    products: (products.data as unknown as Product[]).map((p) => ({ ...p, product_variants: p.product_variants.filter((v) => v.is_active) })),
    categories: categories.data as Named[],
  };
}

async function fetchCheckoutConfig() {
  const [settings, methods] = await Promise.all([
    supabase!
      .from('store_settings')
      .select('*')
      .eq('id', 1)
      .single(),
    supabase!.from('shipping_methods').select('id,name').eq('is_active', true).order('name'),
  ]);
  if (settings.error) throw settings.error;
  if (methods.error) throw methods.error;
  return { settings: settings.data as Settings, methods: methods.data as Named[] };
}

function newLine(product: Product, variant: Variant | null, quantity = 1): Line {
  return {
    key: crypto.randomUUID(),
    productId: product.id,
    variantId: variant?.id ?? null,
    name: product.name,
    variantName: variant?.variant_name ?? null,
    price: product.base_price + (variant?.price_adjustment ?? 0),
    weight: variant?.weight_grams ?? product.unit_weight_grams ?? 0,
    quantity,
    discountType: 'none',
    discountValue: 0,
    orderItemId: null,
  };
}

export function AdminPos() {
  const { can } = useAuth();
  const [params, setParams] = useSearchParams();
  const editId = params.get('edit');
  const repeatId = params.get('repeat');

  const [products, setProducts] = useState<Product[]>([]);
  const [categories, setCategories] = useState<Named[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);
  const [methods, setMethods] = useState<Named[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('');
  const [merge, setMerge] = useState(true);
  const [variantPick, setVariantPick] = useState<Product | null>(null);
  const [stockEdit, setStockEdit] = useState<Product | null>(null);

  const [lines, setLines] = useState<Line[]>([]);
  const [tierText, setTierText] = useState('');
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [recipient, setRecipient] = useState(emptyRecipient);
  const [shipMode, setShipMode] = useState<'pickup' | 'quote' | 'manual'>('pickup');
  const [methodId, setMethodId] = useState('');
  const [destinations, setDestinations] = useState<Destination[]>([]);
  const [dest, setDest] = useState('');
  const [manualFee, setManualFee] = useState('');
  const [quote, setQuote] = useState<{ fee: number; free: boolean } | null>(null);
  const [quoteError, setQuoteError] = useState<string | null>(null);
  const [payMethod, setPayMethod] = useState<PaymentMethod>('cash');
  const [payMode, setPayMode] = useState<'full' | 'deposit' | 'unpaid'>('full');
  const [depPercent, setDepPercent] = useState('50');
  const [depAmount, setDepAmount] = useState('');
  const [notes, setNotes] = useState('');
  const [editing, setEditing] = useState<EditTarget | null>(null);
  const [refundExcess, setRefundExcess] = useState(false);
  const [approvalId, setApprovalId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState<SavedOrder | null>(null);
  const attempt = useRef({ payload: '', key: '' });

  const canDiscount = can('pos.apply_discount');

  const loadCatalog = useCallback(async () => {
    const data = await cachedFetch('catalog:pos', CACHE_TTL.admin, fetchCatalog);
    setProducts(data.products);
    setCategories(data.categories);
    return data.products;
  }, []);

  const reset = useCallback(() => {
    setLines([]);
    setTierText('');
    setCustomer(null);
    setRecipient(emptyRecipient);
    setShipMode('pickup');
    setMethodId('');
    setDest('');
    setManualFee('');
    setPayMethod('cash');
    setPayMode('full');
    setDepPercent('50');
    setDepAmount('');
    setNotes('');
    setEditing(null);
    setRefundExcess(false);
  }, []);

  // Muat katalog, lalu isi keranjang jika membuka ?edit atau ?repeat.
  useEffect(() => {
    if (!supabase) return;
    const db = supabase;
    let active = true;
    void (async () => {
      setLoading(true);
      setError(null);
      setNotice(null);
      reset();
      try {
        const [catalog, config] = await Promise.all([loadCatalog(), cachedFetch('store-settings:pos', CACHE_TTL.admin, fetchCheckoutConfig)]);
        if (!active) return;
        setSettings(config.settings);
        setMethods(config.methods);
        const sourceId = editId ?? repeatId;
        if (!sourceId) return;

        const { data: o, error: e } = await db
          .from('orders')
          .select('*,order_items(*),order_promotions(tier_no,percent)')
          .eq('id', sourceId)
          .single();
        if (e) throw e;
        if (!active) return;
        if (editId && !EDITABLE.includes(o.status)) throw new Error(`Pesanan berstatus ${o.status} tidak bisa diubah.`);

        const items = [...o.order_items].sort((a, b) => a.line_no - b.line_no);
        setRecipient({
          name: o.recipient_name ?? '',
          phone: o.recipient_phone ?? '',
          address: o.recipient_address ?? '',
          city: o.recipient_city ?? '',
          province: o.recipient_province ?? '',
        });
        if (o.customer_id) {
          // Tanpa izin customers.view, pelanggan tetap terhubung lewat nama di pesanan.
          const { data: c } = await db.from('customers').select('id,name,phone,address,city,province,is_reseller').eq('id', o.customer_id).maybeSingle();
          if (!active) return;
          setCustomer(
            (c as Customer | null) ?? { id: o.customer_id, name: o.recipient_name ?? 'Pelanggan', phone: null, address: null, city: null, province: null, is_reseller: false },
          );
        }

        if (repeatId) {
          // Ulangi: hanya pelanggan, produk, dan jumlah, dengan harga sekarang.
          const missing: string[] = [];
          const next: Line[] = [];
          for (const i of items) {
            const p = catalog.find((x) => x.id === i.product_id);
            const v = p?.product_variants.find((x) => x.id === i.variant_id) ?? null;
            if (!p || p.has_variants !== Boolean(v)) {
              missing.push(i.product_name_snapshot);
              continue;
            }
            const same = next.find((l) => l.productId === p.id && l.variantId === (v?.id ?? null));
            if (same) same.quantity += i.quantity;
            else next.push(newLine(p, v, i.quantity));
          }
          setLines(next);
          setNotice(
            `Mengulang ${o.custom_order_id} dengan harga sekarang.` + (missing.length ? ` Tidak lagi tersedia: ${missing.join(', ')}.` : ''),
          );
          return;
        }

        const reserved: Record<string, number> = {};
        for (const i of items) {
          const k = skuKey(i.product_id, i.variant_id);
          reserved[k] = (reserved[k] ?? 0) + i.quantity;
        }
        setLines(
          items.map((i) => ({
            key: i.id,
            productId: i.product_id,
            variantId: i.variant_id,
            name: i.product_name_snapshot,
            variantName: i.variant_name_snapshot,
            price: i.price_at_purchase,
            weight: i.unit_weight_grams,
            quantity: i.quantity,
            discountType: i.discount_type,
            discountValue: i.discount_value,
            orderItemId: i.id,
          })),
        );
        setTierText(
          [...o.order_promotions]
            .sort((a, b) => a.tier_no - b.tier_no)
            .map((t) => `${t.percent}%`)
            .join(' + '),
        );
        setShipMode(o.shipping_mode);
        setMethodId(o.shipping_method_id ?? '');
        setDest(o.shipping_province_code ? `${o.shipping_province_code}|${o.shipping_city_code ?? ''}` : '');
        setManualFee(o.shipping_mode === 'manual' ? String(o.shipping_fee) : '');
        setPayMethod(o.payment_method);
        setNotes(o.notes ?? '');
        setEditing({ id: o.id, number: o.custom_order_id, updatedAt: o.updated_at, paid: o.paid_amount, taxRate: o.tax_rate ?? 0, subtotal: o.subtotal, discount: o.discount_amount, reserved });
      } catch (e) {
        if (active) setError((e as Error).message);
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [editId, repeatId, loadCatalog, reset]);

  const tiers = parseTiers(tierText);
  const totals = useMemo(() => priceCart(lines, tiers ?? []), [lines, tierText]); // eslint-disable-line react-hooks/exhaustive-deps
  const weight = lines.reduce((sum, l) => sum + l.weight * l.quantity, 0);
  const [provinceCode = '', cityCode = ''] = dest.split('|');

  useEffect(() => {
    setDestinations([]);
    if (!supabase || !methodId) return;
    let active = true;
    void supabase.rpc('shipping_destinations', { p_method_id: methodId }).then(({ data, error: e }) => {
      if (!active) return;
      if (e) setQuoteError(e.message);
      else setDestinations((data ?? []) as Destination[]);
    });
    return () => {
      active = false;
    };
  }, [methodId]);

  // Kutipan ongkir memakai RPC yang sama dengan server saat checkout.
  useEffect(() => {
    setQuote(null);
    setQuoteError(null);
    if (!supabase || shipMode !== 'quote' || !methodId || !provinceCode || lines.length === 0) return;
    const db = supabase;
    let active = true;
    const timer = setTimeout(() => {
      void db
        .rpc('shipping_quote', {
          p_method_id: methodId,
          p_province_code: provinceCode,
          p_city_code: cityCode || null,
          p_weight_grams: weight,
          p_subtotal: totals.net,
        })
        .then(({ data, error: e }) => {
          if (!active) return;
          const row = (data as Array<{ quote_fee: number; quote_is_free: boolean }> | null)?.[0];
          if (e || !row) setQuoteError(e?.message ?? 'Tarif tidak tersedia.');
          else setQuote({ fee: Number(row.quote_fee), free: row.quote_is_free });
        });
    }, 300);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [shipMode, methodId, provinceCode, cityCode, weight, totals.net, lines.length]);

  if (!supabase) return null;
  const db = supabase;

  const shippingFee = shipMode === 'manual' ? rpNumber(manualFee) : shipMode === 'quote' ? (quote?.fee ?? 0) : 0;
  const codFee = payMethod === 'cod' ? (settings?.cod_fee ?? 0) : 0;
  const taxRate = editing ? editing.taxRate : (settings?.tax_rate ?? 0);
  const tax = percentOf(totals.net, taxRate);
  const total = totals.net + tax + shippingFee + codFee;
  // Aturan yang sama dengan pos_save_order: edit yang tidak menambah diskon tidak perlu persetujuan lagi.
  const discount = totals.subtotal - totals.net;
  const discountLimit = settings?.discount_approval_percent ?? 100;
  const needsApproval =
    discountNeedsApproval(totals.subtotal, discount, discountLimit) &&
    !can('orders.approve_discount') &&
    !(editing && discount <= editing.discount && discount * editing.subtotal <= editing.discount * totals.subtotal);
  const qrisOk = Boolean(settings?.qris_enabled) && total <= (settings?.qris_max_amount ?? 0);
  const deposit = depPercent ? percentOf(total, Number(depPercent)) : rpNumber(depAmount);
  const mode = payMethod === 'cod' && payMode === 'full' ? 'unpaid' : payMode;
  const excess = editing ? Math.max(editing.paid - total, 0) : 0;

  // Stok yang masih bisa dipakai; null jika produk tidak lagi di katalog (server yang memutuskan).
  function available(productId: string, variantId: string | null): number | null {
    const p = products.find((x) => x.id === productId);
    const stock = variantId ? p?.product_variants.find((v) => v.id === variantId)?.stock_quantity : p?.stock_quantity;
    return stock === undefined ? null : stock + (editing?.reserved[skuKey(productId, variantId)] ?? 0);
  }
  const inCart = (productId: string, variantId: string | null) =>
    lines.filter((l) => l.productId === productId && l.variantId === variantId).reduce((s, l) => s + l.quantity, 0);
  const overStock = lines.find((l) => {
    const a = available(l.productId, l.variantId);
    return a !== null && inCart(l.productId, l.variantId) > a;
  });

  const blocker =
    lines.length === 0
      ? 'Keranjang masih kosong.'
      : tiers === null
        ? 'Format diskon global tidak valid.'
        : overStock
          ? `Stok ${overStock.name}${overStock.variantName ? ` / ${overStock.variantName}` : ''} tidak cukup.`
          : lines.some((l) => (l.discountType === 'percent' || l.discountType === 'amount') && l.discountValue <= 0)
            ? 'Isi nilai diskon item, atau pilih Tanpa diskon.'
            : shipMode === 'quote' && !quote
              ? (quoteError ?? (methodId && provinceCode ? 'Menghitung ongkir…' : 'Pilih kurir dan tujuan.'))
              : shipMode === 'manual' && manualFee.trim() === ''
                ? 'Isi ongkir manual.'
                : payMethod === 'qris' && !qrisOk
                  ? 'QRIS tidak berlaku untuk total ini.'
                  : !editing && mode === 'deposit' && (deposit <= 0 || deposit >= total)
                    ? 'DP harus di atas 0 dan di bawah total.'
                    : excess > 0 && !refundExcess
                      ? 'Konfirmasi pengembalian kelebihan bayar.'
                      : needsApproval && !approvalId
                        ? 'Diskon ini menunggu persetujuan supervisor.'
                        : null;

  function addToCart(product: Product, variant: Variant | null) {
    setLines((prev) => {
      const same = merge && prev.find((l) => l.productId === product.id && l.variantId === (variant?.id ?? null));
      return same ? prev.map((l) => (l === same ? { ...l, quantity: l.quantity + 1 } : l)) : [...prev, newLine(product, variant)];
    });
    setVariantPick(null);
  }
  const patch = (key: string, change: Partial<Line>) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, ...change } : l)));

  function pickCustomer(c: Customer | null) {
    setCustomer(c);
    setRecipient(
      c ? { name: c.name, phone: c.phone ?? '', address: c.address ?? '', city: c.city ?? '', province: c.province ?? '' } : emptyRecipient,
    );
  }

  async function onSubmit() {
    if (blocker || busy) return;
    setBusy(true);
    setError(null);
    const args = {
      p_items: lines.map((l) => ({
        product_id: l.productId,
        variant_id: l.variantId,
        quantity: l.quantity,
        discount_type: l.discountType,
        discount_value: l.discountValue,
        order_item_id: l.orderItemId,
      })),
      p_expected_total: total,
      p_payment_method: payMethod,
      p_payment_mode: mode,
      p_deposit_percentage: mode === 'deposit' && depPercent ? Number(depPercent) : null,
      p_deposit_amount: mode === 'deposit' && !depPercent ? rpNumber(depAmount) : null,
      p_discount_tiers: tiers ?? [],
      p_customer_id: customer?.id ?? null,
      p_recipient_name: recipient.name,
      p_recipient_phone: recipient.phone,
      p_recipient_address: recipient.address,
      p_recipient_province: recipient.province,
      p_recipient_city: recipient.city,
      p_shipping_mode: shipMode,
      p_shipping_method_id: methodId || null,
      p_shipping_province_code: provinceCode || null,
      p_shipping_city_code: cityCode || null,
      p_manual_shipping_fee: shipMode === 'manual' ? rpNumber(manualFee) : null,
      p_notes: notes,
      p_order_id: editing?.id ?? null,
      p_expected_updated_at: editing?.updatedAt ?? null,
      p_refund_excess: refundExcess,
      ...(needsApproval ? { p_discount_approval_id: approvalId } : {}),
    };
    // Percobaan ulang dengan isi yang sama memakai kunci yang sama, jadi pesanan tidak dobel
    // walau respons pertama hilang di jaringan. Isi berubah = kunci baru.
    const payload = JSON.stringify(args);
    if (attempt.current.payload !== payload) attempt.current = { payload, key: crypto.randomUUID() };

    const { data: id, error: e } = await db.rpc('pos_save_order', { p_idempotency_key: attempt.current.key, ...args });
    invalidateCache('catalog');
    if (e) {
      setError(e.message);
      // Harga atau stok di layar mungkin basi: segarkan katalog dan harga baris baru.
      const fresh = await loadCatalog().catch(() => null);
      if (fresh) {
        setLines((prev) =>
          prev.map((l) => {
            if (l.orderItemId) return l;
            const p = fresh.find((x) => x.id === l.productId);
            const v = p?.product_variants.find((x) => x.id === l.variantId) ?? null;
            if (!p) return l;
            const { price, weight: w } = newLine(p, v);
            return { ...l, price, weight: w };
          }),
        );
      }
      setBusy(false);
      return;
    }
    attempt.current = { payload: '', key: '' };
    const { data: order } = await db
      .from('orders')
      .select('id,custom_order_id,status,total_amount,paid_amount,remaining_balance,payment_method')
      .eq('id', id)
      .maybeSingle();
    // Kasir tanpa orders.view tidak bisa membaca tabel pesanan; nomornya diambil dari struk publik.
    const receipt = order ? null : await fetchReceipt(String(id)).catch(() => null);
    const paidNow = editing ? Math.min(editing.paid, total) : mode === 'full' ? total : mode === 'deposit' ? deposit : 0;
    setSaved(
      (order as SavedOrder | null) ?? {
        id: String(id),
        custom_order_id: receipt?.number ?? editing?.number ?? 'Pesanan',
        status: 'pending',
        total_amount: total,
        paid_amount: paidNow,
        remaining_balance: total - paidNow,
        payment_method: payMethod,
      },
    );
    reset();
    setNotice(null);
    setBusy(false);
    void loadCatalog().catch(() => undefined);
  }

  const q = search.trim().toLowerCase();
  const shown = products.filter(
    (p) =>
      (!category || p.category_id === category) &&
      (!q || [p.name, p.sku, ...p.product_variants.map((v) => v.sku)].some((t) => t?.toLowerCase().includes(q))),
  );
  const count = lines.reduce((s, l) => s + l.quantity, 0);

  return (
    <section className="flex flex-col gap-4 pb-6 lg:pb-0">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-2xl font-bold">{editing ? `Ubah ${editing.number}` : 'Kasir'}</h1>
        {(editId || repeatId) && (
          <button type="button" className={`${btn}`} onClick={() => setParams({})}>
            Batal, pesanan baru
          </button>
        )}
      </div>
      {notice && <p className="rounded-2xl border border-line bg-cream p-4 text-sm">{notice}</p>}
      {loading && <BrandLoader label="Memuat katalog…" />}
      {!loading && !settings && <ErrorLine message={error} />}

      {!loading && settings && (
        <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,26rem)]">
          <div className="flex min-w-0 flex-col gap-4">
            <Labeled label="Cari produk atau SKU">
              <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} className={input} />
            </Labeled>
            <div className="flex gap-2 overflow-x-auto p-2" role="group" aria-label="Kategori">
              {[{ id: '', name: 'Semua' }, ...categories].map((c) => (
                <button
                  key={c.id}
                  type="button"
                  aria-pressed={category === c.id}
                  onClick={() => setCategory(c.id)}
                  className={`${btn} shrink-0 ${category === c.id ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}
                >
                  {c.name}
                </button>
              ))}
            </div>
            <fieldset className="flex flex-wrap items-center gap-x-4 text-sm">
              <legend className="sr-only">Saat produk diklik lagi</legend>
              {[
                [true, 'Gabung qty (+1)'],
                [false, 'Baris baru'],
              ].map(([value, label]) => (
                <label key={String(value)} className="flex min-h-12 items-center gap-2">
                  <input type="radio" name="merge" checked={merge === value} onChange={() => setMerge(value as boolean)} />
                  {label}
                </label>
              ))}
            </fieldset>

            {shown.length === 0 ? (
              <p className="rounded-2xl border border-line bg-cream p-4 text-sm">{products.length === 0 ? 'Belum ada produk aktif.' : 'Tidak ada produk yang cocok.'}</p>
            ) : (
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 xl:grid-cols-4">
                {shown.map((p) => {
                  const prices = p.has_variants ? p.product_variants.map((v) => p.base_price + v.price_adjustment) : [p.base_price];
                  const low = Math.min(...prices);
                  const high = Math.max(...prices);
                  const empty = p.has_variants
                    ? p.product_variants.every((v) => (available(p.id, v.id) ?? 0) <= 0)
                    : (available(p.id, null) ?? 0) <= 0;
                  return (
                    <li key={p.id} className="card-surface flex flex-col">
                      <button
                        type="button"
                        disabled={empty}
                        onClick={() => (p.has_variants ? setVariantPick(p) : addToCart(p, null))}
                        className="flex flex-1 flex-col gap-2 p-4 text-left disabled:opacity-50"
                      >
                        {p.main_image_url && <img src={p.main_image_url} alt="" loading="lazy" className="mb-2 aspect-square w-full rounded object-cover" />}
                        <span className="font-semibold leading-tight">{p.name}</span>
                        <span className="font-mono text-xs tabular-nums">
                          {prices.length === 0 ? 'Belum ada varian' : low === high ? formatRupiah(low) : `${formatRupiah(low)} – ${formatRupiah(high)}`}
                        </span>
                      </button>
                      <div className="flex items-center justify-between gap-2 border-t-2 border-line pl-4 text-xs">
                        <span className={empty ? 'font-semibold text-red-700' : 'text-ink-muted'}>{empty ? 'Habis' : `Stok ${p.stock_quantity}`}</span>
                        {can('inventory.adjust_stock') && (
                          <button type="button" onClick={() => setStockEdit(p)} className="min-h-12 px-4 underline" aria-label={`Ubah stok ${p.name}`}>
                            Stok
                          </button>
                        )}
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div id="keranjang" className="flex min-w-0 scroll-mt-4 flex-col gap-4">
            <section className="card-surface flex flex-col gap-4 p-4" aria-label="Keranjang">
              <h2 className="text-lg font-bold">Keranjang ({count})</h2>
              {lines.length === 0 && <p className="text-sm text-ink-muted">Klik produk untuk menambahkannya.</p>}
              <ul className="flex flex-col divide-y-2 divide-ink/10">
                {lines.map((l) => (
                  <CartLine key={l.key} line={l} canDiscount={canDiscount} onChange={(c) => patch(l.key, c)} onRemove={() => setLines((prev) => prev.filter((x) => x.key !== l.key))} />
                ))}
              </ul>
              {canDiscount && lines.length > 0 && (
                <div className="flex flex-col gap-2">
                  <Labeled label="Diskon global (boleh bertingkat)">
                    <input value={tierText} onChange={(e) => setTierText(e.target.value)} placeholder="Contoh: 25% + 5%" aria-invalid={tiers === null} className={input} />
                  </Labeled>
                  <div className="flex flex-wrap gap-2">
                    {TIER_PRESETS.map((t) => (
                      <button key={t} type="button" onClick={() => setTierText(tierText === t ? '' : t)} aria-pressed={tierText === t} className={`${btn} ${tierText === t ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}>
                        {t}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </section>

            <section className="card-surface flex flex-col gap-4 p-4" aria-label="Pelanggan">
              <h2 className="text-lg font-bold">Pelanggan</h2>
              <CustomerPicker customer={customer} onPick={pickCustomer} />
              <details open={shipMode !== 'pickup' || undefined}>
                <summary className="min-h-12 cursor-pointer py-2 text-sm font-semibold">Data penerima</summary>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Labeled label="Nama">
                    <input value={recipient.name} onChange={(e) => setRecipient({ ...recipient, name: e.target.value })} className={input} />
                  </Labeled>
                  <Labeled label="Telepon">
                    <input type="tel" value={recipient.phone} onChange={(e) => setRecipient({ ...recipient, phone: e.target.value })} className={input} />
                  </Labeled>
                  <Labeled label="Alamat" className="sm:col-span-2">
                    <input value={recipient.address} onChange={(e) => setRecipient({ ...recipient, address: e.target.value })} className={input} />
                  </Labeled>
                  <Labeled label="Kota">
                    <input value={recipient.city} onChange={(e) => setRecipient({ ...recipient, city: e.target.value })} className={input} />
                  </Labeled>
                  <Labeled label="Provinsi">
                    <input value={recipient.province} onChange={(e) => setRecipient({ ...recipient, province: e.target.value })} className={input} />
                  </Labeled>
                </div>
              </details>
            </section>

            <section className="card-surface flex flex-col gap-4 p-4" aria-label="Pengiriman">
              <h2 className="text-lg font-bold">Pengiriman</h2>
              <Labeled label="Cara kirim">
                <select value={shipMode} onChange={(e) => setShipMode(e.target.value as typeof shipMode)} className={input}>
                  <option value="pickup">Ambil di toko</option>
                  <option value="quote">Kurir, tarif sistem</option>
                  <option value="manual">Kurir, ongkir manual</option>
                </select>
              </Labeled>
              {shipMode !== 'pickup' && (
                <>
                  <Labeled label={shipMode === 'manual' ? 'Kurir (opsional)' : 'Kurir'}>
                    <select
                      value={methodId}
                      onChange={(e) => {
                        setMethodId(e.target.value);
                        setDest('');
                      }}
                      className={input}
                    >
                      <option value="">Pilih kurir</option>
                      {methods.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.name}
                        </option>
                      ))}
                    </select>
                  </Labeled>
                  {methodId && (
                    <Labeled label={shipMode === 'manual' ? 'Tujuan tarif sistem (opsional)' : 'Tujuan'}>
                      <select
                        value={dest}
                        onChange={(e) => {
                          setDest(e.target.value);
                          const d = destinations.find((x) => `${x.dest_province_code}|${x.dest_city_code ?? ''}` === e.target.value);
                          if (d) setRecipient((r) => ({ ...r, province: d.dest_province_name, city: d.dest_city_name ?? r.city }));
                        }}
                        className={input}
                      >
                        <option value="">{destinations.length ? 'Pilih tujuan' : 'Belum ada tarif untuk kurir ini'}</option>
                        {destinations.map((d) => (
                          <option key={`${d.dest_province_code}|${d.dest_city_code ?? ''}`} value={`${d.dest_province_code}|${d.dest_city_code ?? ''}`}>
                            {d.dest_province_name} — {d.dest_city_name ?? 'semua kota'}
                          </option>
                        ))}
                      </select>
                    </Labeled>
                  )}
                  {shipMode === 'manual' && (
                    <Labeled label="Ongkir manual (Rp)">
                      <input inputMode="numeric" value={manualFee} onChange={(e) => setManualFee(e.target.value.replace(/\D/g, ''))} className={input} />
                      <span className="text-xs font-normal text-ink-muted">Ongkir manual dicatat di audit log.</span>
                    </Labeled>
                  )}
                  <p className="text-sm">
                    Berat {(weight / 1000).toLocaleString('id-ID')} kg
                    {quote?.free && ' · gratis ongkir'}
                  </p>
                  {quoteError && <p className="text-sm text-red-700">{quoteError}</p>}
                </>
              )}
            </section>

            <section className="card-surface flex flex-col gap-4 p-4" aria-label="Pembayaran">
              <h2 className="text-lg font-bold">Pembayaran</h2>
              <Labeled label="Metode">
                <select value={payMethod} onChange={(e) => setPayMethod(e.target.value as PaymentMethod)} className={input}>
                  <option value="cash">{PAYMENT_LABEL.cash}</option>
                  {settings.bank_transfer_enabled && <option value="bank_transfer">{PAYMENT_LABEL.bank_transfer}</option>}
                  {(settings.qris_enabled || payMethod === 'qris') && (
                    <option value="qris" disabled={!qrisOk}>
                      {PAYMENT_LABEL.qris}
                      {!qrisOk && ` (maks ${formatRupiah(settings.qris_max_amount)})`}
                    </option>
                  )}
                  {(settings.enable_cod || payMethod === 'cod') && (
                    <option value="cod">
                      {PAYMENT_LABEL.cod} (+{formatRupiah(settings.cod_fee)})
                    </option>
                  )}
                </select>
              </Labeled>
              {editing ? (
                <p className="text-sm">
                  Sudah dibayar <strong className="font-mono">{formatRupiah(editing.paid)}</strong>. Pelunasan dicatat di halaman Pesanan.
                </p>
              ) : (
                <Labeled label="Uang diterima">
                  <select value={mode} onChange={(e) => setPayMode(e.target.value as typeof payMode)} className={input}>
                    {payMethod !== 'cod' && <option value="full">Lunas</option>}
                    <option value="deposit">DP sebagian</option>
                    <option value="unpaid">Belum dibayar</option>
                  </select>
                </Labeled>
              )}
              {!editing && mode === 'deposit' && (
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap gap-2" role="group" aria-label="Persentase DP">
                    {['30', '50', '70', ''].map((p) => (
                      <button key={p} type="button" aria-pressed={depPercent === p} onClick={() => setDepPercent(p)} className={`${btn} ${depPercent === p ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}>
                        {p ? `${p}%` : 'Nominal'}
                      </button>
                    ))}
                  </div>
                  {depPercent === '' && (
                    <Labeled label="Nominal DP (Rp)">
                      <input inputMode="numeric" value={depAmount} onChange={(e) => setDepAmount(e.target.value.replace(/\D/g, ''))} className={input} />
                    </Labeled>
                  )}
                </div>
              )}
              <Labeled label="Catatan pesanan">
                <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} className={`${input} py-2`} />
                <span className="text-xs font-normal text-ink-muted">Ikut tercetak di packing list, kecuali teks di dalam [kurung siku].</span>
              </Labeled>
            </section>

            <section className="card-surface flex flex-col gap-2 p-4" aria-label="Ringkasan">
              <Row label="Subtotal" value={totals.subtotal} />
              {totals.itemDiscount > 0 && <Row label="Diskon item" value={-totals.itemDiscount} />}
              {totals.globalDiscount > 0 && <Row label="Diskon global" value={-totals.globalDiscount} />}
              {tax > 0 && <Row label={`PPN ${taxRate}%`} value={tax} />}
              {shipMode !== 'pickup' && <Row label={shipMode === 'manual' ? 'Ongkir (manual)' : 'Ongkir'} value={shippingFee} />}
              {codFee > 0 && <Row label="Biaya COD" value={codFee} />}
              <Row label="Total" value={total} strong />
              {!editing && mode === 'deposit' && (
                <>
                  <Row label="DP" value={deposit} />
                  <Row label="Sisa" value={Math.max(total - deposit, 0)} />
                </>
              )}
              {excess > 0 && (
                <label className="flex min-h-12 items-center gap-2 text-sm">
                  <input type="checkbox" checked={refundExcess} disabled={!can('orders.refund')} onChange={(e) => setRefundExcess(e.target.checked)} />
                  Kembalikan kelebihan {formatRupiah(excess)} secara tunai
                  {!can('orders.refund') && ' (butuh izin refund)'}
                </label>
              )}
              {needsApproval && tiers !== null && (
                <ApprovalRequest
                  subtotal={totals.subtotal}
                  discount={discount}
                  limit={discountLimit}
                  summary={[
                    ...lines.map((l) => `${l.quantity}× ${l.name}${l.variantName ? ` / ${l.variantName}` : ''}`),
                    ...(customer ? [`pelanggan ${customer.name}`] : []),
                  ].join(', ')}
                  onApproved={setApprovalId}
                />
              )}
              <ErrorLine message={error} />
              {blocker && lines.length > 0 && <p className="text-sm text-ink-muted">{blocker}</p>}
              {can('pos.checkout') ? (
                <button type="button" disabled={Boolean(blocker) || busy} onClick={() => void onSubmit()} className={`${btnPrimary} text-base`}>
                  {busy && <Spinner />}
                  {busy ? 'Menyimpan…' : editing ? 'Simpan perubahan' : 'Checkout'}
                </button>
              ) : (
                <p className="text-sm">Akun Anda tidak punya izin checkout.</p>
              )}
            </section>
          </div>
        </div>
      )}

      {count > 0 && (
        <a
          href="#keranjang"
          className="fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-10 flex min-h-12 items-center justify-between rounded-lg border border-line bg-gold-soft px-4 font-semibold shadow-[3px_3px_0_var(--color-ink)] lg:hidden"
        >
          <span>{count} item</span>
          <span className="font-mono tabular-nums">{formatRupiah(total)}</span>
        </a>
      )}

      {variantPick && (
        <Modal title={variantPick.name} onClose={() => setVariantPick(null)}>
          <ul className="flex flex-col gap-2">
            {variantPick.product_variants.map((v) => {
              const stock = available(variantPick.id, v.id) ?? 0;
              return (
                <li key={v.id}>
                  <button type="button" disabled={stock <= 0} onClick={() => addToCart(variantPick, v)} className={`${btn} w-full justify-between gap-4 py-2 text-left`}>
                    <span>
                      {v.variant_name}
                      <span className="block text-xs font-normal text-ink-muted">{stock > 0 ? `Stok ${stock}` : 'Habis'}</span>
                    </span>
                    <span className="font-mono tabular-nums">{formatRupiah(variantPick.base_price + v.price_adjustment)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        </Modal>
      )}

      {stockEdit && (
        <StockDialog
          product={stockEdit}
          onClose={() => setStockEdit(null)}
          onSaved={() => {
            setStockEdit(null);
            invalidateCache('catalog');
            void loadCatalog().catch((e: Error) => setError(e.message));
          }}
        />
      )}

      {saved && settings && (
        <Modal title={`${saved.custom_order_id} tersimpan`} onClose={() => (editId || repeatId ? (setSaved(null), setParams({})) : setSaved(null))}>
          <div className="flex flex-col gap-2">
            <Row label="Total" value={saved.total_amount} strong />
            <Row label="Dibayar" value={saved.paid_amount} />
            {saved.remaining_balance > 0 && <Row label="Sisa" value={saved.remaining_balance} />}
            {saved.remaining_balance > 0 && <PaymentInfo settings={settings} total={saved.total_amount} />}
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" autoFocus className={`${btnPrimary}`} onClick={() => (editId || repeatId ? (setSaved(null), setParams({})) : setSaved(null))}>
                Pesanan baru
              </button>
              <a href={appPath(`/?receipt=${saved.id}`)} target="_blank" rel="noreferrer" className={`${btn}`}>
                E-struk
              </a>
              <a href={appPath(`/admin/cetak/invoice?ids=${saved.id}`)} target="_blank" rel="noreferrer" className={`${btn}`}>
                Invoice
              </a>
              {can('orders.view') && (
                <Link to={`/admin/pesanan?q=${encodeURIComponent(saved.custom_order_id)}`} className={`${btn}`}>
                  Lihat pesanan
                </Link>
              )}
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}

function Row({ label, value, strong }: { label: string; value: number; strong?: boolean }) {
  return (
    <p className={`flex justify-between gap-4 ${strong ? 'border-t-2 border-line pt-2 text-lg font-bold' : 'text-sm'}`}>
      <span>{label}</span>
      <span className="font-mono tabular-nums">{formatRupiah(value)}</span>
    </p>
  );
}

// Transfer bank tampil jika rekening terisi; QRIS hanya jika total memenuhi batas.
function PaymentInfo({ settings, total }: { settings: Settings; total: number }) {
  const qris = settings.qris_enabled && total <= settings.qris_max_amount && settings.qris_image_url;
  return (
    <div className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4 text-sm">
      {settings.bank_transfer_enabled && settings.bank_account_number && (
        <p>
          {settings.bank_name} <strong className="font-mono">{settings.bank_account_number}</strong>
          <br />
          a.n. {settings.bank_account_name}
        </p>
      )}
      {qris && <img src={settings.qris_image_url!} alt="Kode QRIS toko" className="mx-auto max-h-72 w-auto bg-white" />}
    </div>
  );
}

function CartLine({ line, canDiscount, onChange, onRemove }: { line: Line; canDiscount: boolean; onChange: (c: Partial<Line>) => void; onRemove: () => void }) {
  const label = `${line.name}${line.variantName ? ` / ${line.variantName}` : ''}`;
  const discount = lineDiscount(line);
  return (
    <li className="flex flex-col gap-2 py-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold leading-tight">{label}</p>
          <p className="font-mono text-xs tabular-nums text-ink-muted">{formatRupiah(line.price)}</p>
        </div>
        <p className="text-right font-mono text-sm font-semibold tabular-nums">
          {discount > 0 && <s className="block text-xs font-normal text-ink-muted">{formatRupiah(lineGross(line))}</s>}
          {formatRupiah(lineGross(line) - discount)}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" aria-label={`Kurangi ${label}`} disabled={line.quantity <= 1} onClick={() => onChange({ quantity: line.quantity - 1 })} className={`${btn} w-12`}>
          −
        </button>
        <input
          aria-label={`Jumlah ${label}`}
          inputMode="numeric"
          value={line.quantity}
          onFocus={(e) => e.target.select()}
          onChange={(e) => onChange({ quantity: Math.min(Math.max(rpNumber(e.target.value), 1), 100000) })}
          className={`${input} w-16! text-center font-mono`}
        />
        <button type="button" aria-label={`Tambah ${label}`} onClick={() => onChange({ quantity: line.quantity + 1 })} className={`${btn} w-12`}>
          +
        </button>
        <button type="button" aria-label={`Hapus ${label}`} onClick={onRemove} className={`${btnDanger} ml-auto`}>
          Hapus
        </button>
      </div>
      {canDiscount && (
        <div className="flex gap-2">
          <select
            aria-label={`Jenis diskon ${label}`}
            value={line.discountType}
            onChange={(e) => onChange({ discountType: e.target.value as DiscountType, discountValue: 0 })}
            className={input}
          >
            <option value="none">Tanpa diskon</option>
            <option value="percent">Diskon %</option>
            <option value="amount">Diskon Rp per baris</option>
            <option value="free">Gratis (100%)</option>
          </select>
          {(line.discountType === 'percent' || line.discountType === 'amount') && (
            <input
              aria-label={`Nilai diskon ${label}`}
              type="number"
              min={0}
              max={line.discountType === 'percent' ? 100 : lineGross(line)}
              step={line.discountType === 'percent' ? 0.01 : 1}
              value={line.discountValue || ''}
              onChange={(e) => {
                const max = line.discountType === 'percent' ? 100 : lineGross(line);
                const value = Math.min(Math.max(Number(e.target.value) || 0, 0), max);
                onChange({ discountValue: line.discountType === 'percent' ? Math.round(value * 100) / 100 : Math.round(value) });
              }}
              className={`${input} w-28! shrink-0 font-mono`}
            />
          )}
        </div>
      )}
    </li>
  );
}

function CustomerPicker({ customer, onPick }: { customer: Customer | null; onPick: (c: Customer | null) => void }) {
  const { can } = useAuth();
  const [text, setText] = useState('');
  const [results, setResults] = useState<Customer[]>([]);
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const columns = 'id,name,phone,address,city,province,is_reseller';
  // Karakter ini punya arti di filter PostgREST.
  const term = text.replace(/[,()*%\\":]/g, ' ').trim();

  useEffect(() => {
    setResults([]);
    if (!supabase || term.length < 2 || adding) return;
    const db = supabase;
    let active = true;
    const timer = setTimeout(() => {
      const digits = term.replace(/\D/g, '').replace(/^(62|0)/, '');
      const filter = digits.length >= 4 ? `name.ilike.%${term}%,phone_normalized.ilike.%${digits}%` : `name.ilike.%${term}%`;
      void db
        .from('customers')
        .select(columns)
        .or(filter)
        .order('name')
        .limit(8)
        .then(({ data, error: e }) => {
          if (!active) return;
          setError(e?.message ?? null);
          setResults((data ?? []) as Customer[]);
        });
    }, 250);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [term, adding]);

  if (customer) {
    return (
      <div className="flex items-center justify-between gap-2">
        <p className="min-w-0">
          <strong>{customer.name}</strong>
          {customer.is_reseller && <span className="ml-2 rounded border border-line bg-gold-soft px-2 text-xs font-semibold">Reseller</span>}
          <span className="block font-mono text-xs text-ink-muted">{customer.phone ?? 'Tanpa telepon'}</span>
        </p>
        <button type="button" onClick={() => onPick(null)} className={`${btn}`}>
          Ganti
        </button>
      </div>
    );
  }
  if (!can('customers.view')) return <p className="text-sm text-ink-muted">Tanpa pelanggan terdaftar. Isi data penerima jika perlu.</p>;

  async function onAdd(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const { data, error: e } = await supabase.from('customers').insert({ name: text.trim(), phone: phone.trim() }).select(columns).single();
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    setAdding(false);
    setText('');
    setPhone('');
    onPick(data as Customer);
  }

  return (
    <form onSubmit={onAdd} className="flex flex-col gap-2">
      <Labeled label={adding ? 'Nama pelanggan baru' : 'Cari nama atau telepon (kosong = pembeli umum)'}>
        <input required={adding} value={text} onChange={(e) => setText(e.target.value)} className={input} />
      </Labeled>
      {results.length > 0 && (
        <ul className="flex flex-col gap-2">
          {results.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => {
                  setText('');
                  onPick(c);
                }}
                className="min-h-12 w-full rounded-lg px-4 text-left text-sm hover:bg-rounded-2xl border border-line bg-cream"
              >
                <strong>{c.name}</strong> <span className="font-mono text-xs text-ink-muted">{c.phone}</span>
                {c.is_reseller && ' · reseller'}
              </button>
            </li>
          ))}
        </ul>
      )}
      {adding && (
        <Labeled label="Nomor WhatsApp">
          <input required type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={input} />
        </Labeled>
      )}
      <ErrorLine message={error} />
      {can('customers.create') && (
        <div className="flex gap-2">
          {adding && (
            <button type="submit" disabled={busy} className={`${btnPrimary}`}>
              Simpan pelanggan
            </button>
          )}
          <button type="button" onClick={() => setAdding(!adding)} className={`${btn}`}>
            {adding ? 'Batal' : 'Pelanggan baru'}
          </button>
        </div>
      )}
    </form>
  );
}

function StockDialog({ product, onClose, onSaved }: { product: Product; onClose: () => void; onSaved: () => void }) {
  const [variantId, setVariantId] = useState(product.product_variants[0]?.id ?? '');
  const [mode, setMode] = useState<'add' | 'set'>('add');
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState(REASONS[0]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const current = product.has_variants ? product.product_variants.find((v) => v.id === variantId)?.stock_quantity : product.stock_quantity;

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    setError(null);
    const target = { p_product_id: product.id, p_variant_id: product.has_variants ? variantId : null, p_reason: reason };
    const { error: e } =
      mode === 'set'
        ? await supabase.rpc('set_stock', { ...target, p_quantity: Number(amount) })
        : await supabase.rpc('adjust_stock', { ...target, p_delta: Number(amount) });
    setBusy(false);
    if (e) setError(e.message);
    else onSaved();
  }

  return (
    <Modal title={`Stok ${product.name}`} onClose={onClose}>
      <form onSubmit={onSubmit} className="flex flex-col gap-4">
        {product.has_variants && (
          <Labeled label="Varian">
            <select required value={variantId} onChange={(e) => setVariantId(e.target.value)} className={input}>
              {product.product_variants.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.variant_name}
                </option>
              ))}
            </select>
          </Labeled>
        )}
        <p className="text-sm">
          Stok sekarang <strong className="font-mono">{current ?? '—'}</strong>
        </p>
        <Labeled label="Cara">
          <select value={mode} onChange={(e) => setMode(e.target.value as 'add' | 'set')} className={input}>
            <option value="add">Tambah stok (+)</option>
            <option value="set">Set stok langsung</option>
          </select>
        </Labeled>
        <Labeled label={mode === 'add' ? 'Jumlah ditambah' : 'Stok baru'}>
          <input required type="number" min={mode === 'add' ? 1 : 0} step={1} value={amount} onChange={(e) => setAmount(e.target.value)} className={input} />
        </Labeled>
        <Labeled label="Alasan">
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={input}>
            {REASONS.map((r) => (
              <option key={r}>{r}</option>
            ))}
          </select>
        </Labeled>
        <ErrorLine message={error} />
        <button type="submit" disabled={busy} className={`${btnPrimary}`}>
          Simpan stok
        </button>
      </form>
    </Modal>
  );
}
