import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { customerMessage } from './customer';
import { supabase } from './supabase';
import { appPath } from '../seo/site';

// Keranjang belanja. Sumber datanya selalu database.
// - Tamu: lewat /api/cart (Edge Function guest-cart). Tokennya di cookie HttpOnly, tidak terlihat di sini.
// - Sudah masuk: lewat RPC my_cart_*. Setelah login, keranjang tamu dipindahkan ke akun (action claim).

export interface CartItem {
  id: string;
  product_id: string;
  variant_id: string | null;
  name: string;
  variant_name: string | null;
  has_variants: boolean;
  sku: string | null;
  image_url: string | null;
  quantity: number;
  unit_price: number;
  /** Harga saat terakhir diubah pelanggan, terisi hanya jika sekarang berbeda. */
  previous_price: number | null;
  stock: number;
  state: 'ok' | 'insufficient' | 'out_of_stock' | 'unavailable';
}
export interface Cart {
  notes: string;
  items: CartItem[];
  total_quantity: number;
  subtotal: number;
}

const EMPTY: Cart = { notes: '', items: [], total_quantity: 0, subtotal: 0 };
const OFFLINE = 'Keranjang belum bisa dihubungi. Periksa koneksi internet, lalu coba lagi.';
const ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

type Body =
  | { action: 'get' }
  | { action: 'add'; product_id: string; variant_id: string | null; quantity: number }
  | { action: 'update'; item_id: string; variant_id: string | null; quantity: number }
  | { action: 'notes'; notes: string };
type Reply = { cart?: Cart; expired?: boolean; error?: string };

interface CartState {
  cart: Cart;
  loading: boolean;
  /** Gagal memuat. Berbeda dengan keranjang kosong. */
  loadError: string | null;
  notice: string | null;
  clearNotice: () => void;
  refresh: () => Promise<string | null>;
  /** Tindakan mengembalikan pesan kesalahan, atau null jika berhasil. */
  add: (productId: string, variantId: string | null, quantity: number) => Promise<string | null>;
  update: (itemId: string, quantity: number, variantId?: string) => Promise<string | null>;
  setNotes: (notes: string) => Promise<string | null>;
}

const CartContext = createContext<CartState | null>(null);

async function post<T>(body: object, token: string): Promise<(T & { error?: string }) | { error: string }> {
  try {
    const res = await fetch(appPath('/api/cart'), {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as T & { error?: string };
    return res.ok ? data : { error: data.error ?? OFFLINE };
  } catch {
    return { error: OFFLINE };
  }
}

const sendGuest = (body: Body): Promise<Reply> => post<Reply>(body, ANON_KEY ?? '');

async function sendMine(body: Body): Promise<Reply> {
  if (!supabase) return { error: OFFLINE };
  const { data, error } = await (body.action === 'get'
    ? supabase.rpc('my_cart_get')
    : body.action === 'add'
      ? supabase.rpc('my_cart_add', { p_product_id: body.product_id, p_variant_id: body.variant_id, p_quantity: body.quantity })
      : body.action === 'update'
        ? supabase.rpc('my_cart_update', { p_item_id: body.item_id, p_quantity: body.quantity, p_variant_id: body.variant_id })
        : supabase.rpc('my_cart_notes', { p_notes: body.notes }));
  return error ? { error: customerMessage(error) } : { cart: data as Cart };
}

// Satu permintaan pada satu waktu, juga antar-tab: dua "tambah" pertama yang bersamaan
// akan membuat dua tamu, dan salah satu barangnya hilang.
let chain: Promise<unknown> = Promise.resolve();
function queued<T>(job: () => Promise<T>): Promise<T> {
  const run = () => ('locks' in navigator ? (navigator.locks.request('st-cart', job) as Promise<T>) : job());
  const next = chain.then(run, run);
  chain = next.catch(() => {});
  return next;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { loading: authLoading, session } = useAuth();
  const userId = session?.user.id ?? null;
  const token = useRef<string | null>(null);
  token.current = session?.access_token ?? null;
  const [cart, setCart] = useState<Cart>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const channel = useRef<BroadcastChannel | null>(null);

  const run = useCallback(async (body: Body): Promise<string | null> => {
    const res = await queued(() => (token.current ? sendMine(body) : sendGuest(body)));
    if (body.action === 'get') {
      setLoading(false);
      setLoadError(res.error ?? null);
    }
    if (res.error || !res.cart) return res.error ?? OFFLINE;
    setCart(res.cart);
    setLoadError(null);
    if (res.expired) {
      setNotice('Keranjang sebelumnya sudah kedaluwarsa, jadi dimulai dari kosong lagi.');
      if (body.action !== 'get') return 'Keranjang sudah kedaluwarsa. Tambahkan barangnya lagi.';
    }
    if (body.action !== 'get') channel.current?.postMessage('changed');
    return null;
  }, []);

  const refresh = useCallback(() => run({ action: 'get' }), [run]);

  // Muat keranjang saat dibuka dan setiap kali akun berganti. Setelah login, keranjang tamu dipindahkan dulu.
  useEffect(() => {
    if (authLoading) return;
    if (userId) {
      void queued(() => post<{ claimed?: boolean; merged?: boolean }>({ action: 'claim' }, token.current ?? '')).then((res) => {
        if ('merged' in res && res.merged) setNotice('Keranjang ini digabung dengan keranjang lama di akun Anda. Periksa lagi jumlahnya.');
        if (res.error) setNotice('Keranjang sebelum masuk belum bisa dipindahkan ke akun. Muat ulang halaman untuk mencoba lagi.');
      });
    }
    setCart(EMPTY);
    setLoading(true);
    void refresh();
  }, [authLoading, userId, refresh]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
    const bc = 'BroadcastChannel' in window ? new BroadcastChannel('st-cart') : null;
    if (bc) bc.onmessage = () => void refresh();
    channel.current = bc;
    return () => {
      document.removeEventListener('visibilitychange', onVisible);
      bc?.close();
      channel.current = null;
    };
  }, [refresh]);

  const value = useMemo<CartState>(
    () => ({
      cart,
      loading,
      loadError,
      notice,
      clearNotice: () => setNotice(null),
      refresh,
      add: (productId, variantId, quantity) => run({ action: 'add', product_id: productId, variant_id: variantId, quantity }),
      update: (itemId, quantity, variantId) => run({ action: 'update', item_id: itemId, quantity, variant_id: variantId ?? null }),
      setNotes: (notes) => run({ action: 'notes', notes }),
    }),
    [cart, loading, loadError, notice, refresh, run],
  );
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartState {
  const ctx = useContext(CartContext);
  if (!ctx) throw new Error('useCart harus dipakai di dalam CartProvider.');
  return ctx;
}
