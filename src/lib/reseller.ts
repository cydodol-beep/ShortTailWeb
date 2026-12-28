import { useCallback, useEffect, useRef, useState } from 'react';
import type { Product, ProductVariant } from '../types';
import { customerAuth, saveError } from './customerAuth';

export interface ResellerLine { product_id: string; variant_id: string | null; quantity: number; name: string }
export interface ResellerItem { product_id: string; variant_id: string | null; name: string; price: number; image?: string }
export interface ResellerRequestItem {
  id: number;
  product_id: string;
  variant_id: string | null;
  product_name: string;
  variant_name: string | null;
  price: number | null;
  quantity: number;
  received_quantity: number | null;
}
export interface ResellerRequest {
  id: string;
  status: 'submitted' | 'approved' | 'rejected' | 'cancelled' | 'shipped';
  note: string | null;
  total: number | null;
  dp_required: number | null;
  closed_reason: string | null;
  created_at: string;
  shipped_at: string | null;
  received_at: string | null;
  reported_at: string | null;
  report_note: string | null;
  resolved_at: string | null;
  items: ResellerRequestItem[];
}
export interface ReadyReseller {
  status: 'ready';
  customer_id: string;
  name: string;
  /** Belum pernah menerima kiriman, jadi minimal pengajuan berlaku. */
  first: boolean;
  dp: { balance: number; initial_dp: number | null; target: number; topup_at: number; needed: number };
  stock: { product_name: string; variant_name: string | null; batch_code: string; price: number; received: number; sold: number; remaining: number }[];
  requests: ResellerRequest[];
  dp_entries: { id: string; kind: 'awal' | 'topup' | 'terpakai' | 'penyesuaian' | 'pengembalian'; amount: number; paid_on: string; note: string | null }[];
  starter: { product_id: string; variant_id: string | null; quantity: number }[];
  excluded: string[];
  bank: { name: string | null; number: string; holder: string | null } | null;
}
export type MyReseller = { status: 'none' | 'unverified' | 'outside' } | ReadyReseller;

export const MIN_FIRST_TOTAL = 5_000_000;
export const DP_RATE = 0.2;
export const ACCESS_CHANGED = 'Akses halaman reseller berubah. Hubungi admin.';

export const itemKey = (i: { product_id: string; variant_id: string | null }) => `${i.product_id}:${i.variant_id ?? ''}`;
export const fullName = (i: { product_name: string; variant_name: string | null }) => [i.product_name, i.variant_name].filter(Boolean).join(' ');
export const tanggal = (iso: string) => new Date(iso).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
export const validQuantity = (n: number) => Number.isInteger(n) && n >= 1 && n <= 9999;

/** Aturan toko: harga varian berdiri sendiri, tidak ditambah harga produk. Sama dengan reseller_check_items di database. */
export const retailPrice = (product: Pick<Product, 'base_price'>, variant?: Pick<ProductVariant, 'price_adjustment'>) =>
  Number((variant ? variant.price_adjustment : product.base_price) ?? 0);

/** Barang yang bisa dititipkan. Toko juga menampilkan is_active kosong, tetapi database menolaknya di sini. `excluded`: produk 3D, dibuat per pesanan. */
export function consignable(products: Product[], excluded: string[]): ResellerItem[] {
  return products.filter((p) => p.is_active && !excluded.includes(p.id)).flatMap((p) => {
    const row = (v?: ProductVariant): ResellerItem => ({
      product_id: p.id, variant_id: v?.id ?? null, name: fullName({ product_name: p.name, variant_name: v?.variant_name ?? null }),
      price: retailPrice(p, v), image: v?.variant_image_url || p.main_image_url,
    });
    return p.variants?.length ? p.variants.map(row) : [row()];
  }).filter((i) => i.price > 0).sort((a, b) => a.name.localeCompare(b.name, 'id'));
}

export function cartSummary(lines: ResellerLine[], catalog: ResellerItem[], first: boolean) {
  const prices = new Map(catalog.map((i) => [itemKey(i), i.price]));
  const total = lines.reduce((sum, l) => sum + (prices.get(itemKey(l)) ?? 0) * l.quantity, 0);
  return {
    total,
    dp: Math.round(total * DP_RATE),
    shortOf: first ? Math.max(MIN_FIRST_TOTAL - total, 0) : 0,
    unavailable: lines.filter((l) => !prices.has(itemKey(l))),
  };
}

/** Aturan 2 x 24 jam dihitung sejak admin menekan Kirim, sama seperti di database. */
export function shipmentState(r: Pick<ResellerRequest, 'shipped_at' | 'received_at' | 'reported_at' | 'resolved_at'>, now = Date.now()) {
  if (r.received_at) return 'diterima';
  if (r.reported_at && !r.resolved_at) return 'selisih';
  return now - Date.parse(r.shipped_at!) < 48 * 3600_000 ? 'dikirim' : 'dianggap diterima';
}

// Per pelanggan: HP bisa dipakai bergantian oleh dua akun.
const cartKey = (customerId: string) => `shorttail_reseller_cart:${customerId}`;
export function readCart(customerId: string): ResellerLine[] {
  try {
    const saved = JSON.parse(localStorage.getItem(cartKey(customerId)) ?? '[]');
    return Array.isArray(saved) ? saved.filter((l) => l && typeof l.product_id === 'string' && typeof l.name === 'string' && typeof l.quantity === 'number') : [];
  } catch {
    return [];
  }
}
export function writeCart(customerId: string, lines: ResellerLine[]) {
  try {
    localStorage.setItem(cartKey(customerId), JSON.stringify(lines));
  } catch {
    // penyimpanan penuh atau diblokir: keranjang tetap ada selama halaman terbuka
  }
}

/** 'none' juga bila SQL-nya belum dijalankan atau sesinya sudah tidak berhak. Gangguan lain dilempar. */
export async function loadMyReseller(): Promise<MyReseller> {
  const { data, error } = await customerAuth.rpc('my_reseller').abortSignal(AbortSignal.timeout(8000));
  if (!error) return data as MyReseller;
  if (/^(PGRST202|42501|PGRST30)/.test(error.code ?? '')) return { status: 'none' };
  throw error;
}

export function resellerError(error: { code?: string; message: string }) {
  if (error.message === ACCESS_CHANGED) return error.message;
  if (/fetch|network|abort/i.test(error.message)) return 'Belum tersimpan. Periksa koneksi internet, lalu coba lagi.';
  return saveError(error);
}

/** Data reseller milik akun yang sedang masuk. Null selama memuat atau bila bukan reseller. */
export function useMyReseller(customerId: string | null) {
  const [state, setState] = useState<{ id: string; data: MyReseller | null } | null>(null);
  const latest = useRef(0);
  const reload = useCallback(async () => {
    if (!customerId) return;
    const run = ++latest.current;
    const data = await loadMyReseller().catch(() => null);
    if (run !== latest.current) return;
    // Tab lain sudah berganti akun: mulai lagi dengan akun yang sekarang.
    if (data?.status === 'ready' && data.customer_id !== customerId) return window.location.reload();
    // Gagal sesaat: pertahankan data terakhir.
    setState((prev) => (data || prev?.id !== customerId ? { id: customerId, data } : prev));
  }, [customerId]);
  useEffect(() => {
    void reload();
    return () => { latest.current++; };
  }, [reload]);
  const current = state?.id === customerId ? state : null;
  return { data: current?.data ?? null, failed: !!current && !current.data, reload };
}
