import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { AccountDialog } from '../components/store/Account';
import { CartDrawer } from '../components/store/CartDrawer';
import { CheckoutDialog } from '../components/store/Checkout';
import { WhatsAppDialog } from '../components/store/menus';
import { Icon, primaryBtn, secondaryBtn, StoreError } from '../components/store/parts';
import { ProductCard, ProductDetail } from '../components/store/products';
import { useAuth } from '../lib/auth';
import { invalidateCache } from '../lib/cache';
import { CartProvider, useCart } from '../lib/cart';
import { authReturnError, useProfile } from '../lib/customer';
import { formatRupiah, maskName, maskPhone } from '../lib/format';
import { filterProducts, getProductPriceDisplay, loadCatalog, loadStoreInfo, productIdFrom, type Catalog, type StoreInfo } from '../lib/store';
import { Seo } from '../seo/Seo';

// WebStore: katalog publik, keranjang, akun pelanggan, dan checkout.
// ?product=ID membuka produk; ?checkout=1 dan ?akun=1 membuka layarnya, juga sepulang dari Google atau email.
export function StorefrontHome() {
  return (
    <CartProvider>
      <Store />
    </CartProvider>
  );
}

const EMPTY_CATALOG: Catalog = { products: [], categories: [] };
type Panel = 'cart' | { ask: string | null } | null;

function Store() {
  const { cart, add, update, refresh, notice, clearNotice } = useCart();
  const { session } = useAuth();
  const customer = useProfile(session?.user.id ?? null);
  const [params, setParams] = useSearchParams();
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [info, setInfo] = useState<StoreInfo | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [authError, setAuthError] = useState(false);

  // Biasanya pesannya tampil di formulir masuk. Ini untuk yang kembali ke halaman depan tanpa layar terbuka.
  useEffect(() => {
    if (authReturnError() && !/[?&](checkout|akun)=/.test(window.location.search)) setAuthError(true);
  }, []);

  const load = useCallback(async () => {
    setError(null);
    try {
      setCatalog(await loadCatalog());
    } catch {
      setError('Produk belum bisa dimuat. Periksa koneksi internet, lalu coba lagi.');
    }
  }, []);
  const reload = useCallback(() => {
    invalidateCache('catalog:store');
    void load();
  }, [load]);

  useEffect(() => {
    void load();
    // Tanpa logo dan nama dari pengaturan, toko tetap memakai nama bawaan.
    loadStoreInfo().then(setInfo, () => {});
  }, [load]);

  const data = catalog ?? EMPTY_CATALOG;
  const shown = useMemo(() => filterProducts(data, search, categoryId), [data, search, categoryId]);
  const categoryName = useMemo(() => new Map(data.categories.map((c) => [c.id, c.name])), [data]);
  const lines = useMemo(() => new Map(cart.items.filter((i) => !i.variant_id).map((i) => [i.product_id, i])), [cart]);

  const productId = productIdFrom(params);
  const product = data.products.find((p) => p.id === productId);
  const openProduct = useCallback((id: string) => setParams({ product: id }, { preventScrollReset: true }), [setParams]);
  const closeProduct = useCallback(() => setParams({}, { preventScrollReset: true }), [setParams]);

  // HTML prerender tidak memuat jendela ini, jadi baru dibuka setelah halaman aktif di browser.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const checkout = mounted && params.has('checkout');
  const account = mounted ? params.get('akun') : null;
  const show = (name: 'checkout' | 'akun') => {
    setPanel(null);
    setAuthError(false);
    setParams({ [name]: '1' }, { preventScrollReset: true });
  };

  // Tambah yang ditolak berarti stok di katalog sudah basi.
  const addFromCard = useCallback(
    async (id: string, variantId: string | null, quantity: number) => {
      const message = await add(id, variantId, quantity);
      if (message) reload();
      return message;
    },
    [add, reload],
  );

  const name = info?.store_name ?? 'ShortTail.id';
  const reset = () => {
    setSearch('');
    setCategoryId(null);
    window.scrollTo({ top: 0 });
  };
  const navBtn = 'inline-flex min-h-11 shrink-0 items-center rounded-full px-3 text-sm font-semibold hover:bg-white/15';
  const tab = 'min-h-11 shrink-0 rounded-full border px-4 text-sm font-semibold';
  const banner = 'flex items-center justify-between gap-3 rounded-2xl bg-amber-50 py-2 pl-4 pr-2 text-sm text-amber-900';

  return (
    <div className="min-h-dvh bg-slate-50 pb-[calc(9rem+env(safe-area-inset-bottom))] text-slate-900">
      {product ? (
        <Seo
          title={product.name}
          description={(product.description?.replace(/\s+/g, ' ').slice(0, 155) || `${product.name}, ${getProductPriceDisplay(product)} di ShortTail.id.`).trim()}
          path={`/?product=${product.id}`}
          image={product.main_image_url ?? undefined}
        />
      ) : (
        <Seo
          title="ShortTail.id: Nametag dan Paspor Anabul"
          description="Belanja nametag, paspor, dan perlengkapan anabul di ShortTail.id. Pilih produk dan simpan di keranjang tanpa perlu membuat akun."
          path="/"
        />
      )}

      <header className="sticky top-0 z-10 bg-gradient-to-r from-emerald-700 via-teal-700 to-emerald-800 text-white shadow">
        <div className="mx-auto flex max-w-6xl flex-col gap-2 px-4 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <div className="flex items-center gap-1">
            <button type="button" onClick={reset} aria-label={`${name}, tampilkan semua produk`} className="mr-auto flex min-h-11 min-w-0 items-center gap-2 text-lg font-extrabold">
              {info?.store_logo_url && <img src={info.store_logo_url} alt="" className="size-9 shrink-0 rounded-xl bg-white object-contain" />}
              <span className="truncate">{name}</span>
            </button>
            <nav aria-label="Menu toko" className="hidden items-center gap-1 md:flex">
              <Link to="/reseller" className={navBtn}>
                Jadi Reseller
              </Link>
              <button type="button" onClick={() => setPanel({ ask: null })} className={navBtn}>
                Tanya WA
              </button>
            </nav>
            <button
              type="button"
              onClick={() => show('akun')}
              aria-label={customer.profile ? `Akun ${customer.profile.name}` : session ? 'Akun' : 'Masuk'}
              className="flex min-h-11 min-w-11 shrink-0 items-center justify-center gap-2 rounded-full px-2 text-sm font-semibold hover:bg-white/15"
            >
              <Icon name="user" className="size-6" />
              <span className="hidden max-w-32 truncate sm:inline">{customer.profile ? maskName(customer.profile.name) : session ? 'Akun' : 'Masuk'}</span>
            </button>
            <button
              type="button"
              onClick={() => setPanel('cart')}
              aria-label={`Keranjang, ${cart.total_quantity} barang`}
              className="relative grid size-11 shrink-0 place-items-center rounded-full hover:bg-white/15"
            >
              <Icon name="cart" className="size-6" />
              {cart.total_quantity > 0 && (
                <span className="absolute right-0 top-0 min-w-5 rounded-full bg-amber-400 px-1 text-center text-xs font-bold leading-5 text-slate-900">{cart.total_quantity}</span>
              )}
            </button>
          </div>
          <label className="relative">
            <span className="sr-only">Cari produk</span>
            <Icon name="search" className="absolute left-3 top-3 size-5 text-slate-500" />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Cari produk"
              className="min-h-11 w-full rounded-full bg-white pl-10 pr-4 text-base text-slate-900 placeholder:text-slate-500"
            />
          </label>
        </div>
      </header>

      <main className="mx-auto flex max-w-6xl flex-col gap-5 px-4 py-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-extrabold sm:text-3xl">Nametag, paspor, dan perlengkapan anabul</h1>
          <p className="text-slate-600">Pilih dulu, keranjang Anda tersimpan tanpa perlu membuat akun.</p>
        </div>
        <nav aria-label="Menu toko" className="flex flex-wrap gap-2 md:hidden">
          <Link to="/reseller" className={`${secondaryBtn} border-amber-500`}>
            Jadi Reseller
          </Link>
        </nav>

        {authError && (
          <div role="alert" className={banner}>
            Belum berhasil masuk, atau tautannya sudah tidak berlaku. Coba lagi dari tombol Masuk.
            <button
              type="button"
              aria-label="Tutup pemberitahuan"
              onClick={() => {
                setAuthError(false);
                closeProduct();
              }}
              className="grid size-11 shrink-0 place-items-center"
            >
              <Icon name="close" />
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className={banner}>
            {notice}
            <button type="button" aria-label="Tutup pemberitahuan" onClick={clearNotice} className="grid size-11 shrink-0 place-items-center">
              <Icon name="close" />
            </button>
          </div>
        )}
        {catalog && productId && !product && (
          <div role="status" className={banner}>
            Produk di tautan ini tidak ditemukan atau sudah tidak dijual.
            <button type="button" aria-label="Tutup pemberitahuan" onClick={closeProduct} className="grid size-11 shrink-0 place-items-center">
              <Icon name="close" />
            </button>
          </div>
        )}

        {data.categories.length > 0 && (
          <div role="group" aria-label="Kategori" className="-mx-4 flex gap-2 overflow-x-auto px-4 [scrollbar-width:none]">
            {[{ id: null, name: 'Semua Produk' }, ...data.categories].map((c) => (
              <button
                key={c.id ?? 'semua'}
                type="button"
                aria-pressed={categoryId === c.id}
                onClick={() => setCategoryId(c.id)}
                className={`${tab} ${categoryId === c.id ? 'border-emerald-700 bg-emerald-700 text-white' : 'border-slate-300 bg-white hover:bg-slate-100'}`}
              >
                {c.name}
              </button>
            ))}
          </div>
        )}

        <StoreError message={error} />
        {error && !catalog ? (
          <button type="button" onClick={reload} className={`${secondaryBtn} self-start`}>
            Coba lagi
          </button>
        ) : !catalog ? (
          <p role="status" className="py-12 text-center text-slate-600">
            Memuat produk…
          </p>
        ) : shown.length === 0 ? (
          <div className="flex flex-col items-center gap-4 py-12 text-center">
            <p>{data.products.length === 0 ? 'Belum ada produk yang dijual.' : 'Tidak ada produk yang cocok.'}</p>
            {data.products.length > 0 && (
              <button type="button" onClick={reset} className={secondaryBtn}>
                Tampilkan semua produk
              </button>
            )}
          </div>
        ) : (
          <>
            <p role="status" className="sr-only">
              {shown.length} produk
            </p>
            <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 md:gap-4 lg:grid-cols-4">
              {shown.map((p, i) => (
                <ProductCard
                  key={p.id}
                  product={p}
                  category={categoryName.get(p.category_id ?? '') ?? null}
                  line={lines.get(p.id)}
                  eager={i < 4}
                  onOpen={openProduct}
                  onAdd={addFromCard}
                  onUpdate={update}
                />
              ))}
            </ul>
          </>
        )}
      </main>

      {/* Blueprint meminta dua tautan di sini. Thank You Note ditambahkan setelah halamannya ada. */}
      <footer className="mx-auto max-w-6xl border-t border-slate-200 px-4 py-6 text-sm">
        <Link to="/reseller" className="inline-flex min-h-11 items-center font-semibold text-emerald-800 underline">
          Pendaftaran Reseller
        </Link>
      </footer>

      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 flex flex-col items-end gap-3 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
        <button
          type="button"
          onClick={() => setPanel({ ask: null })}
          aria-label="Tanya Admin WA"
          className="pointer-events-auto grid size-12 place-items-center rounded-full bg-white text-emerald-800 shadow-lg ring-1 ring-slate-200"
        >
          <Icon name="chat" className="size-6" />
        </button>
        {cart.total_quantity > 0 && (
          <button type="button" onClick={() => setPanel('cart')} className={`${primaryBtn} pointer-events-auto mx-auto w-full max-w-lg px-5 py-3 text-base shadow-lg`}>
            <span className="mr-auto flex items-center gap-2">
              <Icon name="cart" />
              {cart.total_quantity} barang
            </span>
            <span className="tabular-nums">{formatRupiah(cart.subtotal)}</span>
          </button>
        )}
      </div>

      {product && (
        <ProductDetail
          key={product.id}
          product={product}
          category={categoryName.get(product.category_id ?? '') ?? null}
          onClose={closeProduct}
          onAsk={() => setPanel({ ask: product.id })}
          onStockIssue={reload}
        />
      )}
      {panel === 'cart' && <CartDrawer products={data.products} recipient={customer.profile ? `${maskName(customer.profile.name)}, ${maskPhone(customer.profile.phone ?? '')}` : null} onOpen={reload} onCheckout={() => show('checkout')} onClose={() => setPanel(null)} />}
      {checkout && (
        <CheckoutDialog
          products={data.products}
          state={customer}
          onOrdered={() => {
            void refresh();
            reload();
          }}
          onShowOrders={() => show('akun')}
          onClose={closeProduct}
        />
      )}
      {account !== null && <AccountDialog state={customer} resetPassword={account === 'sandi'} onClose={closeProduct} />}
      {panel !== null && typeof panel === 'object' && <WhatsAppDialog products={data.products} productId={panel.ask} onClose={() => setPanel(null)} />}
    </div>
  );
}
