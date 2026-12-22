import { memo, useEffect, useRef, useState } from 'react';
import { useCart, type CartItem } from '../../lib/cart';
import { formatRupiah } from '../../lib/format';
import { getProductPriceDisplay, productLink, productStock, variantPrice, type StoreProduct } from '../../lib/store';
import { Icon, primaryBtn, ProductImage, secondaryBtn, Stepper, StoreDialog, StoreError } from './parts';
import { Spinner } from '../BrandLoader';

const badge = 'rounded-full px-2 py-0 text-xs font-semibold';

function StockBadge({ stock }: { stock: number }) {
  if (stock <= 0) return <span className={`${badge} bg-line text-ink`}>Habis</span>;
  if (stock <= 5) return <span className={`${badge} bg-amber-100 text-amber-900`}>Sisa {stock}</span>;
  return <span className={`${badge} bg-green-soft text-green-deep`}>Stok {stock}</span>;
}

/** Kartu katalog. `line` adalah baris keranjang untuk produk tanpa varian. */
export const ProductCard = memo(function ProductCard({
  product,
  category,
  line,
  eager,
  onOpen,
  onAdd,
  onUpdate,
}: {
  product: StoreProduct;
  category: string | null;
  line: CartItem | undefined;
  eager: boolean;
  onOpen: (id: string) => void;
  onAdd: (productId: string, variantId: string | null, quantity: number) => Promise<string | null>;
  onUpdate: (itemId: string, quantity: number) => Promise<string | null>;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const stock = productStock(product);
  const run = async (action: Promise<string | null>) => {
    setError(null);
    setBusy(true);
    setError(await action);
    setBusy(false);
  };
  return (
    <li className="flex flex-col overflow-hidden rounded-3xl border border-line border-b-4 border-b-gold bg-white">
      <button type="button" onClick={() => onOpen(product.id)} className="flex flex-1 flex-col text-left">
        <ProductImage src={product.main_image_url} alt="" eager={eager} className="w-full" />
        <span className="flex flex-1 flex-col gap-2 p-4">
          <span className="flex min-h-6 flex-wrap gap-2">
            <StockBadge stock={stock} />
            {product.has_variants && <span className={`${badge} bg-gold-soft text-gold-text`}>{product.product_variants.length} varian</span>}
          </span>
          {/* Nama selalu setinggi dua baris supaya SKU, harga, dan tombol sejajar antar kartu. */}
          <span className="line-clamp-2 min-h-[2lh] font-semibold leading-snug text-ink">{product.name}</span>
          <span className="truncate text-xs text-ink-muted">{[category, product.sku].filter(Boolean).join(' · ')}</span>
          <span className="mt-auto pt-2 font-bold text-green-deep">{getProductPriceDisplay(product)}</span>
        </span>
      </button>
      <div className="flex flex-col gap-2 px-4 pb-4">
        {product.has_variants ? (
          <button type="button" onClick={() => onOpen(product.id)} className={`${secondaryBtn} w-full px-2`}>
            Pilih Varian
          </button>
        ) : line && line.stock > 0 ? (
          <div className="flex justify-center">
            <Stepper value={line.quantity} min={0} max={line.stock} label={`Jumlah ${product.name}`} onCommit={(n) => run(onUpdate(line.id, n))} />
          </div>
        ) : (
          <button type="button" disabled={busy || stock <= 0} onClick={() => void run(onAdd(product.id, null, 1))} className={`${primaryBtn} w-full px-2`}>
            {busy && <Spinner />}
            {stock <= 0 ? 'Stok habis' : busy ? 'Menambah…' : '+ Keranjang'}
          </button>
        )}
        <StoreError message={error} />
      </div>
    </li>
  );
});

export function ProductDetail({ product, category, onClose, onAsk, onStockIssue }: { product: StoreProduct; category: string | null; onClose: () => void; onAsk: () => void; onStockIssue: () => void }) {
  const { cart, add } = useCart();
  const buyable = product.product_variants.filter((v) => v.stock_quantity > 0);
  const [variantId, setVariantId] = useState<string | null>(buyable.length === 1 ? buyable[0].id : null);
  const [quantity, setQuantity] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const variant = product.product_variants.find((v) => v.id === variantId) ?? null;
  const inCart = cart.items.find((i) => i.product_id === product.id && i.variant_id === variantId)?.quantity ?? 0;
  const stock = product.has_variants ? (variant?.stock_quantity ?? 0) : product.stock_quantity;
  const left = Math.max(0, stock - inCart);
  const weight = variant?.weight_grams ?? product.unit_weight_grams;
  const sku = variant?.sku ?? product.sku;
  const soldOut = productStock(product) <= 0;

  async function onAdd() {
    setBusy(true);
    setError(null);
    setAdded(false);
    const message = await add(product.id, variantId, Math.min(quantity, left));
    // Stok di katalog bisa sudah basi. Muat ulang supaya angka di halaman ikut benar.
    if (message) onStockIssue();
    if (!alive.current) return;
    setBusy(false);
    setError(message);
    setAdded(!message);
    if (!message) setQuantity(1);
  }

  async function onCopy() {
    const link = productLink(product.id);
    try {
      await navigator.clipboard.writeText(link);
      setCopied('Tautan disalin.');
    } catch {
      setCopied(link);
    }
  }

  return (
    <StoreDialog
      wide
      title="Detail produk"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <StoreError message={error} />
          <p role="status" className="text-sm font-medium text-green-deep empty:hidden">
            {added ? 'Sudah masuk keranjang.' : ''}
          </p>
          <div className="flex items-center gap-4">
            {left > 0 && <Stepper value={Math.min(quantity, left)} max={left} delay={0} label="Jumlah" onCommit={setQuantity} />}
            <button type="button" disabled={busy || left <= 0} onClick={() => void onAdd()} className={`${primaryBtn} flex-1`}>
              {busy && <Spinner />}
              {soldOut ? 'Stok habis' : product.has_variants && !variant ? 'Pilih varian dulu' : left <= 0 ? 'Semua stok ada di keranjang' : busy ? 'Menambah…' : 'Tambah ke Keranjang'}
            </button>
          </div>
        </div>
      }
    >
      <div className="grid gap-6 sm:grid-cols-2">
        <ProductImage src={variant?.variant_image_url ?? product.main_image_url} alt={product.name} eager className="w-full self-start rounded-3xl" />
        <div className="flex flex-col gap-4">
          {category && <p className="text-sm font-medium text-green-deep">{category}</p>}
          <h3 className="text-xl font-bold leading-tight">{product.name}</h3>
          <p className="text-xl font-bold text-green-deep">{variant ? formatRupiah(variantPrice(product, variant)) : getProductPriceDisplay(product)}</p>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm text-ink-muted">
            {(variant || !product.has_variants || soldOut) && <StockBadge stock={stock} />}
            {sku && <span>SKU {sku}</span>}
            {weight ? <span>{weight.toLocaleString('id-ID')} gram</span> : null}
            {inCart > 0 && <span className="font-medium text-green-deep">{inCart} di keranjang</span>}
          </p>
          {product.has_variants && (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-sm font-semibold">Pilih varian</legend>
              <div className="grid grid-cols-2 gap-2">
                {product.product_variants.map((v) => (
                  <label
                    key={v.id}
                    className={`flex min-h-12 flex-col justify-center rounded-2xl border-2 px-4 py-2 text-sm has-focus-visible:outline-3 has-focus-visible:outline-green ${
                      v.stock_quantity <= 0 ? 'cursor-not-allowed border-line bg-cream text-ink-muted' : v.id === variantId ? 'cursor-pointer border-green bg-green-soft' : 'cursor-pointer border-line hover:border-line'
                    }`}
                  >
                    <input
                      type="radio"
                      name="varian"
                      className="sr-only"
                      checked={v.id === variantId}
                      disabled={v.stock_quantity <= 0}
                      onChange={() => {
                        setVariantId(v.id);
                        setQuantity(1);
                        setAdded(false);
                        setError(null);
                      }}
                    />
                    <span className="font-semibold">{v.variant_name}</span>
                    <span className="text-xs">{v.stock_quantity <= 0 ? 'Habis' : `${formatRupiah(variantPrice(product, v))} · stok ${v.stock_quantity}`}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}
          {product.description && <p className="whitespace-pre-line text-sm leading-relaxed text-ink">{product.description}</p>}
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={() => void onCopy()} className={secondaryBtn}>
              Salin Link
            </button>
            <button type="button" onClick={onAsk} className={secondaryBtn}>
              <Icon name="chat" />
              Tanya Admin WA
            </button>
          </div>
          <p role="status" className="break-all text-sm text-ink-muted empty:hidden">
            {copied ?? ''}
          </p>
        </div>
      </div>
    </StoreDialog>
  );
}
