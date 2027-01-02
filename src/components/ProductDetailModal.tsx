import React, { useState, useEffect } from 'react';
import { Product, ProductVariant, CartItem } from '../types';
import { formatRupiah, getProductTotalStock } from '../lib/utils';
import {
  X,
  ShoppingBag,
  Plus,
  Minus,
  Package,
  Tag,
  Weight,
  Layers,
  CheckCircle2,
  Circle,
  Sparkles,
  Info,
  MessageSquare,
  Share2,
  Check,
  ZoomIn,
  Snowflake,
} from 'lucide-react';
import { cartTotal } from '../lib/cart3d';
import { PhotoZoom } from './PhotoZoom';
import { ProductFaq } from './ProductFaq';
import { Sheet } from './Sheet';

interface ProductDetailModalProps {
  product: Product | null;
  cart: CartItem[];
  onClose: () => void;
  onAddToCart: (product: Product, variant?: ProductVariant) => void;
  /** Judul lengkap; keranjang tetap memakai product.name. */
  title: string;
  /** Hewan yang cocok, misalnya "Anjing & Kucing". */
  suits?: string;
  /** Dicentang Freezer di POS. */
  frozen?: boolean;
  onUpdateQuantity: (cartItemId: string, delta: number) => void;
  onOpenWhatsAppChat?: (product: Product) => void;
  /** Produk lain; naik ke atas deskripsi bila produk ini habis. */
  picks?: React.ReactNode;
  /** Produk lain di layar "Masuk keranjang". */
  nextPicks?: React.ReactNode;
  onOpenCart: () => void;
}

const focusOnMount = (el: HTMLElement | null) => el?.focus();

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  cart,
  onClose,
  onAddToCart,
  title,
  suits,
  frozen,
  onUpdateQuantity,
  onOpenWhatsAppChat,
  picks,
  nextPicks,
  onOpenCart,
}) => {
  const [selectedVariant, setSelectedVariant] = useState<ProductVariant | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [added, setAdded] = useState(false);
  const [zoomed, setZoomed] = useState(false);
  useEffect(() => setAdded(false), [product?.id]);

  useEffect(() => {
    if (product?.has_variants && product.variants && product.variants.length > 0) {
      const inStock = product.variants.find((v) => Number(v.stock_quantity) > 0);
      setSelectedVariant(inStock || product.variants[0]);
    } else {
      setSelectedVariant(null);
    }
  }, [product]);

  if (!product) return null;

  const displayPrice = selectedVariant
    ? Number(selectedVariant.price_adjustment)
    : Number(product.base_price);
  const displayStock = selectedVariant
    ? Number(selectedVariant.stock_quantity)
    : Number(product.stock_quantity);
  const displaySku = selectedVariant?.sku || product.sku;
  const displayWeight = selectedVariant?.weight_grams || product.unit_weight_grams;
  const displayImage = selectedVariant?.variant_image_url || product.main_image_url;
  const isOutOfStock = displayStock <= 0;
  const soldOut = getProductTotalStock(product) <= 0;

  // Cart item matching for the active selected variant or base product
  const cartItemId = selectedVariant
    ? `${product.id}-${selectedVariant.id}`
    : `${product.id}-base`;
  const cartItem = cart.find((item) => item.id === cartItemId);
  const currentCartQty = cartItem ? cartItem.quantity : 0;

  const closeButton = (
    <button
      onClick={onClose}
      className="absolute top-3.5 right-3.5 z-20 w-9 h-9 rounded-full bg-white/90 hover:bg-slate-100 text-slate-600 flex items-center justify-center transition-all cursor-pointer shadow-md border border-slate-200/60"
      title="Tutup"
    >
      <X className="w-5 h-5" />
    </button>
  );

  const stepper = (
    <div className="bg-emerald-50 border border-emerald-200 rounded-2xl p-1.5 shrink-0">
      <div className="flex items-center space-x-1.5">
        <button
          onClick={() => onUpdateQuantity(cartItemId, -1)}
          className="w-10 h-10 bg-white hover:bg-emerald-100 text-emerald-800 rounded-xl flex items-center justify-center font-bold transition-colors cursor-pointer shadow-2xs border border-emerald-200"
          title="Kurangi Qty"
        >
          <Minus className="w-4 h-4" />
        </button>
        <span className="w-8 text-center font-black text-base text-emerald-950">
          {currentCartQty}
        </span>
        <button
          onClick={() => onUpdateQuantity(cartItemId, 1)}
          disabled={currentCartQty >= displayStock}
          className="w-10 h-10 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl flex items-center justify-center font-bold transition-colors cursor-pointer shadow-2xs disabled:opacity-40 disabled:cursor-not-allowed"
          title="Tambah Qty"
        >
          <Plus className="w-4 h-4" />
        </button>
      </div>
    </div>
  );

  const cartButton = (className: string) => (
    <button
      type="button"
      onClick={onOpenCart}
      className={`min-h-12 flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-bold px-4 rounded-2xl text-sm shadow-md shadow-emerald-200 transition-colors cursor-pointer ${className}`}
    >
      <ShoppingBag className="w-4 h-4 shrink-0" aria-hidden="true" />
      <span>
        Lihat keranjang ({cart.reduce((sum, item) => sum + item.quantity, 0)}) · <span className="whitespace-nowrap">{formatRupiah(cartTotal(cart))}</span>
      </span>
    </button>
  );

  const wide: React.ComponentProps<typeof Sheet>['wide'] = { place: 'sm:items-center justify-center sm:p-4', panel: 'sm:rounded-3xl sm:max-w-2xl sm:max-h-[90vh] sm:border border-slate-200/80', from: { opacity: 0, scale: 0.95, y: 15 }, transition: { duration: 0.2 } };

  if (added && currentCartQty > 0) {
    return (
      <Sheet label="Masuk keranjang" onClose={onClose} wide={wide}>
        {closeButton}
        <div className="p-4 max-sm:pt-0 sm:p-6 space-y-5 overflow-y-auto flex-1">
          <div className="flex items-center gap-3 pr-11">
            <span className="w-16 h-16 shrink-0 rounded-xl border border-slate-200 bg-slate-50 p-1 flex items-center justify-center">
              {displayImage ? <img src={displayImage} alt="" className="max-h-full max-w-full object-contain" /> : <Package className="w-7 h-7 text-slate-300" aria-hidden="true" />}
            </span>
            {/* Fokus ke sini: tombol Tambah yang baru ditekan sudah hilang. */}
            <div ref={focusOnMount} tabIndex={-1} className="min-w-0 outline-none">
              <p className="flex items-center gap-1 text-sm font-bold text-emerald-700">
                <CheckCircle2 className="w-4 h-4 shrink-0" aria-hidden="true" /> Masuk keranjang
              </p>
              <h2 className="text-base font-bold text-slate-900 leading-snug line-clamp-2 break-words">{product.name}</h2>
              <p className="text-xs text-slate-600">{[selectedVariant?.variant_name, formatRupiah(displayPrice)].filter(Boolean).join(' · ')}</p>
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 text-sm font-semibold text-slate-700">
            Jumlah
            {stepper}
          </div>
          {nextPicks}
        </div>
        <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200/80 space-y-1">
          {cartButton('w-full')}
          <button type="button" onClick={onClose} className="w-full min-h-11 rounded-2xl text-sm font-semibold text-slate-700 hover:bg-slate-100 cursor-pointer">
            Lanjut belanja
          </button>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      label={title}
      onClose={onClose}
      wide={wide}
    >
          {closeButton}
          {zoomed && displayImage && (
            <PhotoZoom name={product.name} photo={displayImage} productId={selectedVariant?.variant_image_url ? undefined : product.id} onClose={() => setZoomed(false)} />
          )}

          {/* Modal Scrollable Body */}
          <div key={product.id} className="p-4 sm:p-6 space-y-6 overflow-y-auto flex-1">
            {/* Top Product Header (Image + Title/Category/Specs) */}
            <div className="flex flex-col sm:flex-row gap-5 items-start">
              {/* Product Image Frame */}
              <div className="w-full sm:w-48 h-48 sm:h-52 bg-gradient-to-b from-slate-50 to-slate-100/70 rounded-2xl border border-slate-200/70 flex items-center justify-center p-4 shrink-0 relative overflow-hidden group">
                {displayImage ? (
                  <button type="button" onClick={() => setZoomed(true)} aria-label={`Perbesar foto ${product.name}`} className="absolute inset-0 p-4 flex items-center justify-center rounded-2xl cursor-zoom-in">
                    <img
                      src={displayImage}
                      alt=""
                      className="max-h-full max-w-full object-contain drop-shadow-xs group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700">
                      <ZoomIn className="w-3.5 h-3.5" aria-hidden="true" /> Perbesar foto
                    </span>
                  </button>
                ) : (
                  <Package className="w-16 h-16 text-slate-300 stroke-[1.5]" />
                )}

                {selectedVariant && (
                  <div className="pointer-events-none absolute bottom-2.5 left-2.5 right-2.5 bg-purple-900/90 backdrop-blur-md text-white text-[10px] font-bold px-2.5 py-1 rounded-lg shadow-xs flex items-center justify-between">
                    <span className="flex items-center space-x-1 truncate">
                      <Layers className="w-3 h-3 text-purple-300 inline shrink-0" />
                      <span className="truncate">{selectedVariant.variant_name}</span>
                    </span>
                    <span className="text-[9px] bg-purple-700/80 px-1.5 py-0.5 rounded text-purple-100 shrink-0 ml-1">
                      Aktif
                    </span>
                  </div>
                )}
              </div>

              {/* Product Title & Key Information */}
              <div className="flex-1 min-w-0 space-y-2.5">
                <div>
                  {product.category && (
                    <span className="inline-block text-[10px] font-extrabold uppercase tracking-wider text-emerald-800 bg-emerald-50 border border-emerald-200/60 px-2.5 py-0.5 rounded-md mb-1.5">
                      {product.category}
                    </span>
                  )}
                  <h2 className="text-lg sm:text-xl font-black text-slate-900 leading-snug break-words">
                    {title}
                  </h2>
                </div>

                {/* Main Price Display */}
                {product.coming_soon ? <p className="inline-block px-3 py-1 rounded-lg bg-amber-100 text-amber-900 text-base font-extrabold">Coming Soon</p> : <div className="flex items-baseline space-x-2">
                  <span className="text-2xl sm:text-3xl font-black text-emerald-600">
                    {formatRupiah(displayPrice)}
                  </span>
                  {product.has_variants && (
                    <span className="text-xs font-semibold text-slate-400">
                      / varian
                    </span>
                  )}
                </div>}
                {suits && <p className="text-sm text-slate-600">Cocok untuk <strong className="text-slate-900">{suits}</strong></p>}

                {/* Specs Badges */}
                <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                  {frozen && (
                    <span className="bg-sky-50 text-sky-900 border border-sky-200 font-bold px-2.5 py-1 rounded-lg flex items-center space-x-1">
                      <Snowflake className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Simpan di freezer</span>
                    </span>
                  )}
                  {displaySku && (
                    <div className="flex items-center space-x-1.5 bg-slate-100 text-slate-700 font-semibold px-2.5 py-1 rounded-lg border border-slate-200/60">
                      <Tag className="w-3.5 h-3.5 text-slate-400" />
                      <span>SKU: {displaySku}</span>
                    </div>
                  )}

                  {displayWeight ? (
                    <div className="flex items-center space-x-1.5 bg-slate-100 text-slate-700 font-semibold px-2.5 py-1 rounded-lg border border-slate-200/60">
                      <Weight className="w-3.5 h-3.5 text-slate-400" />
                      <span>{displayWeight} gram</span>
                    </div>
                  ) : null}

                  {!product.coming_soon && <div
                    className={`flex items-center space-x-1.5 font-bold px-2.5 py-1 rounded-lg border ${
                      isOutOfStock
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    }`}
                  >
                    <Package className="w-3.5 h-3.5" />
                    <span>{isOutOfStock ? 'Stok Habis' : `Stok Tersedia: ${displayStock}`}</span>
                  </div>}
                </div>
              </div>
            </div>

            {/* Variant Selector Section */}
            {!product.coming_soon && product.has_variants && product.variants && product.variants.length > 0 && (
              <div className="space-y-3 pt-2 border-t border-slate-100">
                <div className="flex items-center justify-between">
                  <div className="flex items-center space-x-2">
                    <Layers className="w-4 h-4 text-purple-600" />
                    <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      Pilih Varian Produk
                    </h3>
                  </div>

                  {selectedVariant && (
                    <span className="text-[11px] font-bold text-purple-700 bg-purple-50 border border-purple-200/80 px-2.5 py-0.5 rounded-full flex items-center space-x-1">
                      <span>Terpilih:</span>
                      <span className="text-purple-900 font-extrabold">{selectedVariant.variant_name}</span>
                    </span>
                  )}
                </div>

                {/* Variant List / Cards Grid */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {product.variants.map((variant) => {
                    const isSelected = selectedVariant?.id === variant.id;
                    const varOutOfStock = Number(variant.stock_quantity) <= 0;
                    const varPrice = Number(variant.price_adjustment);

                    return (
                      <button
                        key={variant.id}
                        type="button"
                        disabled={varOutOfStock}
                        onClick={() => setSelectedVariant(variant)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer relative flex items-center space-x-3 ${
                          isSelected
                            ? 'border-purple-600 bg-purple-50/80 shadow-xs ring-2 ring-purple-500/20'
                            : varOutOfStock
                            ? 'border-slate-200 bg-slate-50 opacity-50 cursor-not-allowed'
                            : 'border-slate-200 hover:border-slate-300 bg-white hover:bg-slate-50/80'
                        }`}
                      >
                        {/* Radio Icon */}
                        <div className="shrink-0">
                          {isSelected ? (
                            <CheckCircle2 className="w-5 h-5 text-purple-600" />
                          ) : (
                            <Circle className="w-5 h-5 text-slate-300" />
                          )}
                        </div>

                        {/* Variant Details */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-1">
                            <span
                              className={`text-xs sm:text-sm font-bold truncate ${
                                isSelected ? 'text-purple-950 font-black' : 'text-slate-900'
                              }`}
                            >
                              {variant.variant_name}
                            </span>
                            {varOutOfStock && (
                              <span className="text-[9px] font-bold bg-rose-100 text-rose-700 px-1.5 py-0.5 rounded shrink-0">
                                Habis
                              </span>
                            )}
                          </div>

                          <div className="flex items-center justify-between mt-1 text-xs">
                            <span className="font-extrabold text-emerald-600">
                              {formatRupiah(varPrice)}
                            </span>
                            {!varOutOfStock && (
                              <span className="text-[10px] font-medium text-slate-500">
                                Stok: {variant.stock_quantity}
                              </span>
                            )}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {soldOut && picks}

            {/* Description Section */}
            <div className="pt-2 border-t border-slate-100">
              <h3 className="text-xs font-black text-slate-800 uppercase tracking-wider mb-2 flex items-center space-x-1.5">
                <Info className="w-3.5 h-3.5 text-slate-400" />
                <span>Deskripsi Produk</span>
              </h3>
              <p className="text-xs sm:text-sm text-slate-600 leading-relaxed whitespace-pre-line bg-slate-50/70 p-3.5 rounded-2xl border border-slate-100">
                {product.description || 'Tidak ada deskripsi tambahan untuk produk ini.'}
              </p>
            </div>

            <ProductFaq key={product.id} productId={product.id} headingClass="text-xs font-black text-slate-800 uppercase tracking-wider mb-2" />

            {!soldOut && picks}
          </div>

          {/* Sticky Modal Action Footer */}
          <div className="p-4 sm:p-5 bg-slate-50 border-t border-slate-200/80 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 shrink-0">
            {!product.coming_soon && <div className="min-w-0">
              <span className="text-[10px] font-extrabold text-slate-400 uppercase tracking-wider block">
                Total Harga {selectedVariant ? `(${selectedVariant.variant_name})` : ''}
              </span>
              <span className="text-xl sm:text-2xl font-black text-emerald-600 leading-none">
                {formatRupiah(displayPrice)}
              </span>
            </div>}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const prodUrl = `${window.location.origin}/produk/${product.id.slice(0, 8)}`;
                  navigator.clipboard.writeText(prodUrl);
                  setCopiedLink(true);
                  setTimeout(() => setCopiedLink(false), 2000);
                }}
                className="bg-white hover:bg-slate-100 text-slate-700 border border-slate-200/90 px-3.5 py-3 rounded-2xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-2xs"
                title="Salin link produk"
              >
                {copiedLink ? (
                  <>
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Tersalin!</span>
                  </>
                ) : (
                  <>
                    <Share2 className="w-4 h-4 text-slate-500" />
                    <span>Salin Link</span>
                  </>
                )}
              </button>

              {onOpenWhatsAppChat && (
                <button
                  type="button"
                  onClick={() => {
                    onOpenWhatsAppChat(product);
                  }}
                  className="bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200/80 px-3.5 py-3 rounded-2xl text-xs font-bold flex items-center space-x-1.5 transition-all cursor-pointer shadow-2xs"
                  title="Tanyakan detail produk ini ke Admin via WhatsApp"
                >
                  <MessageSquare className="w-4 h-4 text-emerald-600" />
                  <span>Tanya Admin WA</span>
                </button>
              )}

              {product.coming_soon ? null : currentCartQty > 0 ? (
                <>
                  {stepper}
                  {cartButton('flex-1 sm:flex-initial')}
                </>
              ) : (
                <button
                  onClick={() => { onAddToCart(product, selectedVariant || undefined); setAdded(true); }}
                  disabled={isOutOfStock}
                  className="flex-1 sm:flex-initial flex items-center justify-center space-x-2 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-5 py-3.5 rounded-2xl text-xs sm:text-sm font-bold shadow-md shadow-emerald-200 transition-all cursor-pointer disabled:bg-slate-200 disabled:text-slate-400 disabled:shadow-none disabled:cursor-not-allowed"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>
                    {isOutOfStock
                      ? 'Stok Habis'
                      : selectedVariant
                      ? `Tambah Varian ke Keranjang`
                      : 'Tambah ke Keranjang'}
                  </span>
                </button>
              )}
            </div>
          </div>
    </Sheet>
  );
};
