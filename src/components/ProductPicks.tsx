import React from 'react';
import type { CartItem, Product, ProductVariant } from '../types';
import { formatRupiah, getProductPriceDisplay } from '../lib/utils';
import { variantLeft } from '../lib/cart3d';
import { PackageCheck } from 'lucide-react';

export interface Pick {
  product: Product;
  variant?: ProductVariant;
}

interface ProductPicksProps {
  title: string;
  picks: Pick[];
  onOpen: (product: Product) => void;
  /** Tanpa ini kotak hanya membuka detail. */
  onAdd?: (product: Product, variant?: ProductVariant) => void;
  cart?: CartItem[];
  /** Kolom di layar lebar; di HP selalu tiga. */
  wide?: boolean;
}

/** Baris produk kecil supaya tidak ada halaman yang berhenti tanpa pilihan. */
export const ProductPicks: React.FC<ProductPicksProps> = ({ title, picks, onOpen, onAdd, cart = [], wide }) => {
  if (picks.length === 0) return null;
  return (
    <section className="text-left">
      <h3 className="font-editorial text-lg font-semibold text-[#262320] mb-3">{title}</h3>
      <ul className={`grid grid-cols-3 gap-2.5 ${wide ? 'sm:grid-cols-6' : ''}`}>
        {picks.map(({ product, variant }) => {
          const image = variant?.variant_image_url || product.main_image_url;
          const choose = !variant && !!product.has_variants && !!product.variants?.length;
          const inCart = cart.filter((i) => i.product.id === product.id && i.selectedVariant?.id === variant?.id).reduce((sum, i) => sum + i.quantity, 0);
          const label = choose ? 'Pilih' : inCart > 0 ? `✓ ${inCart} di keranjang` : '+ Tambah';
          return (
            <li key={`${product.id}-${variant?.id}`} className="min-w-0 flex flex-col rounded-2xl border border-[#EAE3D8] bg-white p-2">
              <button type="button" onClick={() => onOpen(product)} className="flex-1 text-left cursor-pointer rounded-xl min-w-0">
                <span className="flex aspect-square items-center justify-center rounded-xl bg-[#F5F1EB] p-1.5 mb-1.5 text-[#AEA498]">
                  {image ? <img src={image} alt="" loading="lazy" decoding="async" className="w-full h-full object-contain" /> : <PackageCheck className="w-7 h-7 stroke-[1.4]" aria-hidden="true" />}
                </span>
                <strong className="block text-xs font-semibold text-[#262320] leading-snug line-clamp-2 break-words">{product.name}</strong>
                {variant && <span className="block text-[11px] text-[#6B635A] truncate">{variant.variant_name}</span>}
                <span className="block text-[11px] font-bold text-emerald-700 mt-0.5">{variant ? formatRupiah(Number(variant.price_adjustment)) : getProductPriceDisplay(product)}</span>
              </button>
              {onAdd && (
                <button
                  type="button"
                  onClick={() => (choose ? onOpen(product) : onAdd(product, variant))}
                  aria-label={`${label} ${product.name}`}
                  disabled={!choose && variantLeft(cart, product, variant) < 1}
                  className="mt-2 w-full min-h-10 rounded-xl bg-emerald-600 hover:bg-emerald-700 disabled:bg-emerald-50 disabled:text-emerald-900 text-white text-xs font-semibold cursor-pointer disabled:cursor-default transition-colors"
                >
                  {label}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
};
