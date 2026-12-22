import { useCallback, useEffect, useState, type FormEvent, type InputHTMLAttributes } from 'react';
import { MediaUploader } from '../components/MediaUploader';
import { useAuth } from '../lib/auth';
import { invalidateCache } from '../lib/cache';
import { supabase } from '../lib/supabase';

// Katalog: kategori, produk, varian, dan stok. Perubahan stok dan harga lewat RPC (migrasi 0450).
// Pemeriksaan permission di sini hanya untuk tampilan. Database tetap menjadi penjaga utama.

type Result = { error: { message: string } | null };

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  is_active: boolean;
  sort_order: number;
}
interface ProductRow {
  id: string;
  name: string;
  sku: string | null;
  base_price: number;
  stock_quantity: number;
  has_variants: boolean;
  is_active: boolean;
  description: string | null;
  category_id: string | null;
  unit_weight_grams: number | null;
  main_image_url: string | null;
}
interface VariantRow {
  id: string;
  variant_name: string;
  sku: string | null;
  stock_quantity: number;
  price_adjustment: number;
  is_active: boolean;
  variant_image_url: string | null;
}
interface LowStockRow {
  item_kind: string;
  product_id: string;
  variant_id: string | null;
  item_name: string;
  item_sku: string | null;
  item_stock: number;
}

// Pilihan cepat alasan perubahan stok. Alasan tetap bisa diubah bebas.
const STOCK_REASON_PRESETS = ['Stok awal', 'Barang masuk', 'Barang rusak', 'Koreksi hitung fisik', 'Barang hilang'];

const rupiah = (n: number) => new Intl.NumberFormat('id-ID', { style: 'currency', currency: 'IDR', maximumFractionDigits: 0 }).format(n);
const slugify = (s: string) => s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '');

function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="text-sm text-red-700">
      {message}
    </p>
  );
}

function Input(props: InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  const { label, ...rest } = props;
  return (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      <input {...rest} className="rounded-md border border-ink/30 bg-white px-3 py-2" />
    </label>
  );
}

// ---------------------------------------------------------------------------
// Kategori
// ---------------------------------------------------------------------------
export function AdminCategories() {
  const { can } = useAuth();
  const canManage = can('categories.manage');
  const [rows, setRows] = useState<CategoryRow[]>([]);
  const [name, setName] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase
      .from('categories')
      .select('id,name,slug,is_active,sort_order')
      .order('sort_order')
      .order('name');
    if (e) setError(e.message);
    else setRows((data ?? []) as CategoryRow[]);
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
    if (e) {
      setError(e.message);
      return;
    }
    invalidateCache('catalog');
    await load();
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) return;
    await run(() =>
      db.from('categories').insert({ name: trimmed, slug: slugify(trimmed), sort_order: Number(sortOrder) || 0 }),
    );
    setName('');
    setSortOrder('0');
  }

  return (
    <section className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-semibold">Kategori</h1>
      <ErrorLine message={error} />

      {canManage && (
        <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
          <Input label="Nama kategori" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="Urutan" type="number" value={sortOrder} onChange={(e) => setSortOrder(e.target.value)} />
          <button type="submit" disabled={busy} className="rounded-md border border-ink px-4 py-2 text-sm disabled:opacity-60">
            Tambah kategori
          </button>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink/30">
              <th className="py-2 pr-3">Nama</th>
              <th className="py-2 pr-3">Slug</th>
              <th className="py-2 pr-3">Urutan</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((c) => (
              <tr key={c.id} className="border-b border-ink/10">
                <td className="py-2 pr-3">{c.name}</td>
                <td className="py-2 pr-3 font-mono text-xs">{c.slug}</td>
                <td className="py-2 pr-3">{c.sort_order}</td>
                <td className="py-2 pr-3">{c.is_active ? 'Aktif' : 'Nonaktif'}</td>
                <td className="flex gap-2 py-2">
                  {canManage && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void run(() => db.from('categories').update({ is_active: !c.is_active }).eq('id', c.id))}
                        className="rounded-md border border-ink px-2 py-1 text-xs"
                      >
                        {c.is_active ? 'Nonaktifkan' : 'Aktifkan'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (window.confirm(`Hapus kategori "${c.name}"? Kategori yang masih dipakai produk tidak bisa dihapus.`)) {
                            void run(() => db.rpc('delete_category_safe', { p_category_id: c.id }));
                          }
                        }}
                        className="rounded-md border border-red-700 px-2 py-1 text-xs text-red-700"
                      >
                        Hapus
                      </button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Produk dan varian
// ---------------------------------------------------------------------------
export function AdminProducts() {
  const { can } = useAuth();
  const canCreate = can('products.create');
  const canUpdate = can('products.update');
  const canPrice = can('products.update_price');
  const canDelete = can('products.delete');
  const canStock = can('inventory.adjust_stock');

  const [rows, setRows] = useState<ProductRow[]>([]);
  const [search, setSearch] = useState('');
  const [name, setName] = useState('');
  const [sku, setSku] = useState('');
  const [price, setPrice] = useState('0');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [categories, setCategories] = useState<Array<{ id: string; name: string }>>([]);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data, error: e } = await supabase
      .from('products')
      .select('id,name,sku,base_price,stock_quantity,has_variants,is_active,description,category_id,unit_weight_grams,main_image_url')
      .order('name')
      .limit(500);
    if (e) setError(e.message);
    else setRows((data ?? []) as ProductRow[]);
  }, []);

  useEffect(() => {
    void load();
    void supabase
      ?.from('categories')
      .select('id,name')
      .order('sort_order')
      .then(({ data }) => setCategories(data ?? []));
  }, [load]);

  if (!supabase) return null;
  const db = supabase;

  async function run(action: () => PromiseLike<Result>) {
    setBusy(true);
    setError(null);
    const { error: e } = await action();
    setBusy(false);
    if (e) {
      setError(e.message);
      return;
    }
    invalidateCache('catalog');
    await load();
  }

  async function onCreate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await run(() =>
      db.from('products').insert({
        name: name.trim(),
        sku: sku.trim() || null,
        base_price: Number(price) || 0,
        is_active: true,
        has_variants: false,
      }),
    );
    setName('');
    setSku('');
    setPrice('0');
  }

  const filtered = rows.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.sku ?? '').toLowerCase().includes(q);
  });

  return (
    <section className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-semibold">Produk</h1>
      <ErrorLine message={error} />

      <Input label="Cari nama atau SKU" value={search} onChange={(e) => setSearch(e.target.value)} />

      {canCreate && (
        <form onSubmit={onCreate} className="flex flex-wrap items-end gap-3">
          <Input label="Nama produk" value={name} onChange={(e) => setName(e.target.value)} required />
          <Input label="SKU" value={sku} onChange={(e) => setSku(e.target.value)} />
          <Input label="Harga dasar" type="number" min="0" value={price} onChange={(e) => setPrice(e.target.value)} />
          <button type="submit" disabled={busy} className="rounded-md border border-ink px-4 py-2 text-sm disabled:opacity-60">
            Tambah produk
          </button>
        </form>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-ink/30">
              <th className="py-2 pr-3">Nama</th>
              <th className="py-2 pr-3">SKU</th>
              <th className="py-2 pr-3">Harga dasar</th>
              <th className="py-2 pr-3">Stok</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {filtered.map((p) => (
              <ProductLine
                key={p.id}
                product={p}
                categories={categories}
                open={openId === p.id}
                onToggle={() => setOpenId(openId === p.id ? null : p.id)}
                busy={busy}
                perms={{ canUpdate, canPrice, canDelete, canStock }}
                onRun={run}
                onReload={load}
              />
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function ProductLine({
  product,
  categories,
  open,
  onToggle,
  busy,
  perms,
  onRun,
  onReload,
}: {
  product: ProductRow;
  categories: Array<{ id: string; name: string }>;
  open: boolean;
  onToggle: () => void;
  busy: boolean;
  perms: { canUpdate: boolean; canPrice: boolean; canDelete: boolean; canStock: boolean };
  onRun: (action: () => PromiseLike<Result>) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const db = supabase!;
  const [newPrice, setNewPrice] = useState(String(product.base_price));
  return (
    <>
      <tr className="border-b border-ink/10">
        <td className="py-2 pr-3">{product.name}</td>
        <td className="py-2 pr-3 font-mono text-xs">{product.sku ?? '—'}</td>
        <td className="py-2 pr-3">{rupiah(product.base_price)}</td>
        <td className="py-2 pr-3">{product.stock_quantity}{product.has_variants ? ' (dari varian)' : ''}</td>
        <td className="py-2 pr-3">{product.is_active ? 'Aktif' : 'Nonaktif'}</td>
        <td className="flex flex-wrap gap-2 py-2">
          <button type="button" onClick={onToggle} className="rounded-md border border-ink px-2 py-1 text-xs">
            {open ? 'Tutup' : 'Detail'}
          </button>
          {perms.canUpdate && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onRun(() => db.from('products').update({ is_active: !product.is_active }).eq('id', product.id))}
              className="rounded-md border border-ink px-2 py-1 text-xs"
            >
              {product.is_active ? 'Nonaktifkan' : 'Aktifkan'}
            </button>
          )}
          {perms.canDelete && (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Hapus produk "${product.name}"? Produk di keranjang pelanggan tidak bisa dihapus.`)) {
                  void onRun(() => db.rpc('delete_product_safe', { p_product_id: product.id }));
                }
              }}
              className="rounded-md border border-red-700 px-2 py-1 text-xs text-red-700"
            >
              Hapus
            </button>
          )}
        </td>
      </tr>
      {open && (
        <tr className="border-b border-ink/10 bg-ink/5">
          <td colSpan={6} className="p-4">
            <div className="flex flex-col gap-4">
              {perms.canUpdate && <ProductInfoForm product={product} categories={categories} busy={busy} onRun={onRun} />}
              {perms.canPrice && (
                <div className="flex flex-wrap items-end gap-2">
                  <Input label="Harga dasar baru" type="number" min="0" value={newPrice} onChange={(e) => setNewPrice(e.target.value)} />
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void onRun(() => db.rpc('set_product_base_price', { p_product_id: product.id, p_price: Number(newPrice) }))}
                    className="rounded-md border border-ink px-3 py-2 text-sm"
                  >
                    Simpan harga
                  </button>
                </div>
              )}
              {!product.has_variants && perms.canStock && (
                <StockForm productId={product.id} variantId={null} label="Stok produk" busy={busy} onRun={onRun} />
              )}
              <VariantsPanel product={product} perms={perms} busy={busy} onRun={onRun} onReload={onReload} />
            </div>
          </td>
        </tr>
      )}
    </>
  );
}

/** Isi yang dilihat pelanggan di toko: foto, kategori, deskripsi, dan berat kirim. */
function ProductInfoForm({
  product,
  categories,
  busy,
  onRun,
}: {
  product: ProductRow;
  categories: Array<{ id: string; name: string }>;
  busy: boolean;
  onRun: (action: () => PromiseLike<Result>) => Promise<void>;
}) {
  const db = supabase!;
  const [description, setDescription] = useState(product.description ?? '');
  const [categoryId, setCategoryId] = useState(product.category_id ?? '');
  const [weight, setWeight] = useState(product.unit_weight_grams === null ? '' : String(product.unit_weight_grams));
  return (
    <div className="flex flex-col gap-3">
      <MediaUploader
        target="product"
        label="Foto produk (JPG, PNG, atau WebP)"
        currentUrl={product.main_image_url ?? ''}
        disabled={busy}
        hint="Foto langsung tersimpan setelah selesai diproses. Foto persegi tampil paling pas."
        onUploaded={(url) => void onRun(() => db.from('products').update({ main_image_url: url }).eq('id', product.id))}
      />
      <form
        className="flex flex-col gap-3"
        onSubmit={(e) => {
          e.preventDefault();
          void onRun(() =>
            db
              .from('products')
              .update({
                description: description.trim() || null,
                category_id: categoryId || null,
                unit_weight_grams: weight === '' ? null : Number(weight),
              })
              .eq('id', product.id),
          );
        }}
      >
        <div className="flex flex-wrap items-end gap-2">
          <label className="flex flex-col gap-1 text-sm">
            Kategori
            <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)} className="rounded-md border border-ink/30 bg-white px-3 py-2">
              <option value="">Tanpa kategori</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <Input label="Berat (gram)" type="number" min="0" value={weight} onChange={(e) => setWeight(e.target.value)} />
        </div>
        <label className="flex flex-col gap-1 text-sm">
          Deskripsi
          <textarea
            rows={4}
            maxLength={3000}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            className="rounded-md border border-ink/30 bg-white px-3 py-2"
          />
        </label>
        <button type="submit" disabled={busy} className="self-start rounded-md border border-ink px-3 py-2 text-sm disabled:opacity-60">
          Simpan info produk
        </button>
      </form>
    </div>
  );
}

function StockForm({
  productId,
  variantId,
  label,
  busy,
  onRun,
}: {
  productId: string;
  variantId: string | null;
  label: string;
  busy: boolean;
  onRun: (action: () => PromiseLike<Result>) => Promise<void>;
}) {
  const db = supabase!;
  const [delta, setDelta] = useState('0');
  const [reason, setReason] = useState('');
  return (
    <form
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void onRun(() =>
          db.rpc('adjust_stock', {
            p_product_id: productId,
            p_variant_id: variantId,
            p_delta: Number(delta),
            p_reason: reason,
          }),
        );
      }}
    >
      <span className="text-sm font-medium">{label}</span>
      <div className="flex flex-wrap items-end gap-2">
        <Input label="Perubahan (+/-)" type="number" value={delta} onChange={(e) => setDelta(e.target.value)} required />
        <Input label="Alasan" value={reason} onChange={(e) => setReason(e.target.value)} required minLength={3} />
        <button type="submit" disabled={busy} className="rounded-md border border-ink px-3 py-2 text-sm disabled:opacity-60">
          Sesuaikan stok
        </button>
      </div>
      <div className="flex flex-wrap gap-2 text-xs">
        {STOCK_REASON_PRESETS.map((preset) => (
          <button
            key={preset}
            type="button"
            onClick={() => setReason(preset)}
            className="rounded-full border border-ink/40 px-3 py-1 hover:bg-ink/10"
          >
            {preset}
          </button>
        ))}
      </div>
    </form>
  );
}

function VariantsPanel({
  product,
  perms,
  busy,
  onRun,
  onReload,
}: {
  product: ProductRow;
  perms: { canUpdate: boolean; canPrice: boolean; canDelete: boolean; canStock: boolean };
  busy: boolean;
  onRun: (action: () => PromiseLike<Result>) => Promise<void>;
  onReload: () => Promise<void>;
}) {
  const db = supabase!;
  const [variants, setVariants] = useState<VariantRow[]>([]);
  const [vName, setVName] = useState('');
  const [vSku, setVSku] = useState('');
  const [error, setError] = useState<string | null>(null);

  const loadVariants = useCallback(async () => {
    const { data, error: e } = await db
      .from('product_variants')
      .select('id,variant_name,sku,stock_quantity,price_adjustment,is_active,variant_image_url')
      .eq('product_id', product.id)
      .order('variant_name');
    if (e) setError(e.message);
    else setVariants((data ?? []) as VariantRow[]);
  }, [db, product.id]);

  useEffect(() => {
    void loadVariants();
  }, [loadVariants, product.stock_quantity]);

  async function addVariant(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!product.has_variants) {
      await db.from('products').update({ has_variants: true }).eq('id', product.id);
    }
    await onRun(() =>
      db.from('product_variants').insert({ product_id: product.id, variant_name: vName.trim(), sku: vSku.trim() || null, is_active: true }),
    );
    setVName('');
    setVSku('');
    await loadVariants();
    await onReload();
  }

  return (
    <div className="flex flex-col gap-3">
      <h3 className="font-semibold">Varian</h3>
      <ErrorLine message={error} />
      {perms.canUpdate && (
        <form onSubmit={addVariant} className="flex flex-wrap items-end gap-2">
          <Input label="Nama varian" value={vName} onChange={(e) => setVName(e.target.value)} required />
          <Input label="SKU varian" value={vSku} onChange={(e) => setVSku(e.target.value)} />
          <button type="submit" disabled={busy} className="rounded-md border border-ink px-3 py-2 text-sm disabled:opacity-60">
            Tambah varian
          </button>
        </form>
      )}
      {variants.map((v) => (
        <div key={v.id} className="flex flex-col gap-2 rounded-md border border-ink/20 bg-white p-3">
          <div className="text-sm">
            <strong>{v.variant_name}</strong> · SKU {v.sku ?? '—'} · stok {v.stock_quantity} · selisih harga {rupiah(v.price_adjustment)}
          </div>
          {perms.canUpdate && (
            <MediaUploader
              target="product"
              label={`Foto ${v.variant_name} (opsional)`}
              currentUrl={v.variant_image_url ?? ''}
              disabled={busy}
              hint="Tanpa foto varian, toko memakai foto produk."
              onUploaded={(url) =>
                void onRun(() => db.from('product_variants').update({ variant_image_url: url }).eq('id', v.id)).then(loadVariants)
              }
            />
          )}
          {perms.canPrice && (
            <VariantPriceForm variantId={v.id} current={v.price_adjustment} busy={busy} onRun={onRun} />
          )}
          {perms.canStock && (
            <StockForm productId={product.id} variantId={v.id} label={`Stok ${v.variant_name}`} busy={busy} onRun={onRun} />
          )}
        </div>
      ))}
    </div>
  );
}

function VariantPriceForm({
  variantId,
  current,
  busy,
  onRun,
}: {
  variantId: string;
  current: number;
  busy: boolean;
  onRun: (action: () => PromiseLike<Result>) => Promise<void>;
}) {
  const db = supabase!;
  const [value, setValue] = useState(String(current));
  return (
    <form
      className="flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        void onRun(() => db.rpc('set_variant_price_adjustment', { p_variant_id: variantId, p_adjustment: Number(value) }));
      }}
    >
      <Input label="Selisih harga" type="number" value={value} onChange={(e) => setValue(e.target.value)} />
      <button type="submit" disabled={busy} className="rounded-md border border-ink px-3 py-2 text-sm disabled:opacity-60">
        Simpan selisih
      </button>
    </form>
  );
}

// ---------------------------------------------------------------------------
// Stok rendah
// ---------------------------------------------------------------------------
export function AdminInventory() {
  const [threshold, setThreshold] = useState('5');
  const [rows, setRows] = useState<LowStockRow[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    setLoading(true);
    setError(null);
    const { data, error: e } = await supabase.rpc('low_stock_items', { p_threshold: Number(threshold) || 0 });
    setLoading(false);
    if (e) setError(e.message);
    else setRows((data ?? []) as LowStockRow[]);
  }, [threshold]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="flex flex-col gap-6">
      <h1 className="font-display text-2xl font-semibold">Stok rendah</h1>
      <div className="flex flex-wrap items-end gap-3">
        <Input label="Batas stok" type="number" min="0" value={threshold} onChange={(e) => setThreshold(e.target.value)} />
        <button type="button" onClick={() => void load()} disabled={loading} className="rounded-md border border-ink px-3 py-2 text-sm">
          Muat ulang
        </button>
      </div>
      <ErrorLine message={error} />
      {!error && rows.length === 0 && !loading && <p className="text-ink-muted">Tidak ada item dengan stok di bawah batas.</p>}
      <ul className="flex flex-col gap-2">
        {rows.map((r) => (
          <li key={`${r.product_id}-${r.variant_id ?? 'p'}`} className="flex justify-between rounded-md border border-ink/20 bg-white p-3 text-sm">
            <span>
              {r.item_name}
              {r.item_sku ? <span className="ml-2 font-mono text-xs text-ink-muted">{r.item_sku}</span> : null}
            </span>
            <strong className={r.item_stock === 0 ? 'text-red-700' : ''}>{r.item_stock}</strong>
          </li>
        ))}
      </ul>
    </section>
  );
}
