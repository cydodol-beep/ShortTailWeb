import { useEffect, useRef, useState, type RefObject } from 'react';
import { useCart, type CartItem } from '../../lib/cart';
import { formatRupiah } from '../../lib/format';
import { variantPrice, type StoreProduct } from '../../lib/store';
import { field, Icon, primaryBtn, ProductImage, secondaryBtn, Stepper, StoreDialog, StoreError } from './parts';
import { BrandLoader } from '../BrandLoader';

export function CartDrawer({ products, recipient, onOpen, onCheckout, onClose }: { products: StoreProduct[]; recipient: string | null; onOpen: () => void; onCheckout: () => void; onClose: () => void }) {
  const { cart, loading, loadError, refresh } = useCart();
  // Stok dan harga bisa berubah sejak halaman dibuka, termasuk pada pilihan varian.
  useEffect(() => {
    void refresh();
    onOpen();
  }, [refresh, onOpen]);

  const blocked = cart.items.some((i) => i.state !== 'ok');
  return (
    <StoreDialog
      side
      title={`Keranjang${cart.total_quantity > 0 ? ` (${cart.total_quantity})` : ''}`}
      onClose={onClose}
      footer={
        cart.items.length > 0 && (
          <div className="flex flex-col gap-4">
            <div className="flex items-baseline justify-between">
              <span className="font-semibold">Subtotal</span>
              <span className="text-xl font-bold tabular-nums text-green-deep">{formatRupiah(cart.subtotal)}</span>
            </div>
            <p className="text-sm text-ink-muted">Ongkos kirim dan PPN dihitung saat checkout.</p>
            {recipient && <p className="text-sm text-ink-muted">Penerima: {recipient}</p>}
            {blocked && <p className="text-sm font-medium text-amber-900">Sesuaikan dulu barang yang ditandai di atas.</p>}
            <button type="button" disabled={blocked} onClick={onCheckout} className={`${primaryBtn} w-full`}>
              Proses Checkout Sekarang
            </button>
          </div>
        )
      }
    >
      <StoreError message={loadError} />
      {loadError && (
        <button type="button" onClick={() => void refresh()} className={`${secondaryBtn} mt-4`}>
          Coba lagi
        </button>
      )}
      {loading ? (
        <BrandLoader label="Memuat keranjang…" />
      ) : cart.items.length === 0 ? (
        !loadError && (
          <div className="flex flex-col items-center gap-4 py-6 text-center">
            <Icon name="cart" className="size-12 text-ink-muted" />
            <p>Keranjang masih kosong.</p>
            <button type="button" onClick={onClose} className={primaryBtn}>
              Lihat produk
            </button>
          </div>
        )
      ) : (
        <div className="flex flex-col gap-4">
          <ul className="flex flex-col divide-y divide-line">
            {cart.items.map((item) => (
              <CartLine key={item.id} item={item} product={products.find((p) => p.id === item.product_id)} />
            ))}
          </ul>
          <Notes />
        </div>
      )}
    </StoreDialog>
  );
}

export function CartLine({ item, product }: { item: CartItem; product: StoreProduct | undefined }) {
  const { update } = useCart();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (quantity: number, variantId?: string) => {
    setBusy(true);
    setError(null);
    setError(await update(item.id, quantity, variantId));
    setBusy(false);
  };
  const sellable = item.state === 'ok' || item.state === 'insufficient';
  const label = item.variant_name ? `${item.name}, ${item.variant_name}` : item.name;
  // Varian yang sudah tidak dijual tetap harus terlihat sebagai pilihan sekarang.
  const known = product?.product_variants.some((v) => v.id === item.variant_id);

  return (
    <li className="flex flex-col gap-2 py-4 first:pt-0">
      <div className="flex gap-4">
        <ProductImage src={item.image_url} alt="" className="w-20 shrink-0 self-start rounded-2xl" />
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <p className="font-semibold leading-snug">{item.name}</p>
          {item.variant_id && product ? (
            <label className="flex flex-col gap-2 text-xs text-ink-muted">
              Varian
              <select value={item.variant_id} disabled={busy} onChange={(e) => void run(item.quantity, e.target.value)} className={field}>
                {!known && <option value={item.variant_id}>{item.variant_name}</option>}
                {product.product_variants.map((v) => (
                  <option key={v.id} value={v.id} disabled={v.stock_quantity <= 0 && v.id !== item.variant_id}>
                    {v.variant_name} · {formatRupiah(variantPrice(product, v))}
                    {v.stock_quantity <= 0 ? ' (habis)' : ''}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            item.variant_name && <p className="text-sm text-ink-muted">{item.variant_name}</p>
          )}
          <p className="text-sm">
            <span className="font-semibold tabular-nums">{formatRupiah(item.unit_price)}</span>
            {item.previous_price !== null && <span className="text-ink-muted"> · sebelumnya {formatRupiah(item.previous_price)}</span>}
          </p>
        </div>
      </div>
      {item.state === 'insufficient' && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          Stok hanya tersisa {item.stock}.
          <button type="button" disabled={busy} onClick={() => void run(item.stock)} className={secondaryBtn}>
            Ubah jadi {item.stock}
          </button>
        </div>
      )}
      {!sellable && (
        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
          {item.state === 'out_of_stock' ? 'Stok habis. Hapus barang ini' : 'Barang ini sudah tidak dijual. Hapus dulu'}
          {item.has_variants && product ? ' atau pilih varian lain.' : ' untuk melanjutkan.'}
        </p>
      )}
      <StoreError message={error} />
      <div className="flex items-center justify-between gap-2">
        {sellable ? (
          <Stepper value={item.quantity} max={item.stock} label={`Jumlah ${label}`} onCommit={(n) => run(n)} />
        ) : (
          <span className="text-sm text-ink-muted">Jumlah {item.quantity}</span>
        )}
        <span className="flex items-center gap-2">
          {sellable && <span className="font-bold tabular-nums">{formatRupiah(item.unit_price * item.quantity)}</span>}
          <button type="button" disabled={busy} aria-label={`Hapus ${label}`} onClick={() => void run(0)} className="min-h-12 rounded-full px-4 text-sm font-semibold text-red-700 hover:bg-red-50 disabled:opacity-50">
            Hapus
          </button>
        </span>
      </div>
    </li>
  );
}

/** Mengembalikan pesan kesalahan, atau null jika catatan sudah tersimpan. */
export type SaveNotes = () => Promise<string | null>;

export function Notes({ saveNow }: { saveNow?: RefObject<SaveNotes | null> }) {
  const { cart, setNotes } = useCart();
  const [text, setText] = useState(cart.notes);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const saved = useRef(cart.notes);
  const latest = useRef(text);
  latest.current = text;

  // Perubahan dari tab lain ikut tampil, kecuali pelanggan sedang mengetik di sini.
  useEffect(() => {
    if (latest.current.trim() === saved.current) setText(cart.notes);
    saved.current = cart.notes;
  }, [cart.notes]);

  const save: SaveNotes = async () => {
    if (latest.current.trim() === saved.current) return null;
    const message = await setNotes(latest.current);
    setError(message);
    setStatus(message ? null : 'Catatan tersimpan.');
    return message;
  };
  const saveRef = useRef(save);
  saveRef.current = save;
  // Checkout menyimpan catatan yang baru diketik sebelum membuat pesanan.
  useEffect(() => {
    if (!saveNow) return;
    saveNow.current = () => saveRef.current();
    return () => {
      saveNow.current = null;
    };
  }, [saveNow]);
  useEffect(() => {
    if (text.trim() === saved.current) return;
    setStatus(null);
    const timer = window.setTimeout(() => void saveRef.current(), 800);
    return () => window.clearTimeout(timer);
  }, [text]);
  // Laci ditutup sebelum sempat tersimpan.
  useEffect(() => () => void saveRef.current(), []);

  return (
    <div className="flex flex-col gap-2">
      <label className="flex flex-col gap-2 text-sm font-semibold">
        Catatan pesanan (opsional)
        <textarea rows={3} maxLength={500} value={text} onChange={(e) => setText(e.target.value)} className={`${field} py-2 font-normal`} />
      </label>
      <p role="status" className="text-sm text-ink-muted empty:hidden">
        {status ?? ''}
      </p>
      <StoreError message={error} />
    </div>
  );
}
