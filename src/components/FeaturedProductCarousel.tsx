import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion, useReducedMotion, PanInfo } from 'motion/react';
import { ChevronLeft, ChevronRight, Layers, PackageCheck, ShoppingBag, ArrowUpRight } from 'lucide-react';
import { Product, ProductVariant } from '../types';
import {
  getProductPriceDisplay,
  getProductTotalStock,
  isProductActive,
} from '../lib/utils';

interface FeaturedProductCarouselProps {
  products: Product[];
  onOpenDetail: (product: Product) => void;
  onAddToCart: (product: Product, variant?: ProductVariant) => void;
}

const MAX_CAROUSEL_ITEMS = 7;
const AUTO_ROTATE_MS = 5200;
const SWIPE_THRESHOLD = 48;

export const FeaturedProductCarousel: React.FC<FeaturedProductCarouselProps> = ({
  products,
  onOpenDetail,
  onAddToCart,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const [activeIndex, setActiveIndex] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [failedImageIds, setFailedImageIds] = useState<Set<string>>(new Set());
  const containerRef = useRef<HTMLDivElement>(null);

  // Select up to 7 active products dynamically from the live Supabase catalog.
  // Prioritize in-stock items that already have images hydrated so the hero stage looks rich immediately.
  const featuredProducts = useMemo(() => {
    const active = products.filter(isProductActive);
    if (active.length === 0) return [];

    const ranked = [...active].sort((a, b) => {
      const aHasImg = a.main_image_url ? 1 : 0;
      const bHasImg = b.main_image_url ? 1 : 0;
      if (aHasImg !== bHasImg) return bHasImg - aHasImg;

      const aInStock = getProductTotalStock(a) > 0 ? 1 : 0;
      const bInStock = getProductTotalStock(b) > 0 ? 1 : 0;
      if (aInStock !== bInStock) return bInStock - aInStock;

      return 0;
    });

    return ranked.slice(0, MAX_CAROUSEL_ITEMS);
  }, [products]);

  const count = featuredProducts.length;

  useEffect(() => {
    if (activeIndex >= count && count > 0) {
      setActiveIndex(0);
    }
  }, [activeIndex, count]);

  useEffect(() => {
    if (count <= 1 || isPaused || prefersReducedMotion) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => (prev + 1) % count);
    }, AUTO_ROTATE_MS);
    return () => window.clearInterval(timer);
  }, [count, isPaused, prefersReducedMotion]);

  if (count === 0) return null;

  const goPrev = () => setActiveIndex((prev) => (prev - 1 + count) % count);
  const goNext = () => setActiveIndex((prev) => (prev + 1) % count);

  const handleDragEnd = (_event: MouseEvent | TouchEvent | PointerEvent, info: PanInfo) => {
    if (count <= 1) return;
    if (info.offset.x < -SWIPE_THRESHOLD || info.velocity.x < -300) {
      goNext();
    } else if (info.offset.x > SWIPE_THRESHOLD || info.velocity.x > 300) {
      goPrev();
    }
  };

  // Compute shortest circular signed distance from activeIndex
  const getRelativeOffset = (index: number): number => {
    let diff = index - activeIndex;
    if (diff > count / 2) diff -= count;
    if (diff < -count / 2) diff += count;
    return diff;
  };

  const activeProduct = featuredProducts[activeIndex] || featuredProducts[0];
  const activeHasVariants = Boolean(
    activeProduct.has_variants && activeProduct.variants && activeProduct.variants.length > 0
  );
  const activeTotalStock = getProductTotalStock(activeProduct);
  const activeOutOfStock = activeTotalStock <= 0;

  return (
    <section
      aria-label="Sorotan Produk Pilihan"
      className="relative select-none"
      onMouseEnter={() => setIsPaused(true)}
      onMouseLeave={() => setIsPaused(false)}
      onFocus={() => setIsPaused(true)}
      onBlur={() => setIsPaused(false)}
    >
      {/* Top subtle caption & arrow controls */}
      <div className="flex items-end justify-between gap-4 mb-5 px-1">
        <div>
          <p className="font-hand text-xl sm:text-2xl text-emerald-700 leading-none mb-1">
            Dipilih khusus untuk anabul
          </p>
          <h3 className="font-editorial text-xl sm:text-2xl font-semibold text-[#262320] tracking-tight leading-snug">
            Sorotan Katalog Hari Ini
          </h3>
        </div>

        {count > 1 && (
          <div className="flex items-center gap-2 shrink-0">
            <span className="hidden sm:inline text-xs font-medium text-[#7A7268] tabular-nums mr-1">
              {String(activeIndex + 1).padStart(2, '0')} / {String(count).padStart(2, '0')}
            </span>
            <button
              type="button"
              onClick={goPrev}
              aria-label="Produk sebelumnya"
              className="w-10 h-10 rounded-full bg-white border border-[#E5DDD2] text-[#262320] hover:border-emerald-600 hover:text-emerald-700 flex items-center justify-center transition-colors shadow-xs cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={goNext}
              aria-label="Produk berikutnya"
              className="w-10 h-10 rounded-full bg-white border border-[#E5DDD2] text-[#262320] hover:border-emerald-600 hover:text-emerald-700 flex items-center justify-center transition-colors shadow-xs cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>
        )}
      </div>

      {/* 3D Coverflow / Stacked Polaroid Stage */}
      <div
        ref={containerRef}
        className="perspective-stage relative h-[390px] sm:h-[420px] w-full flex items-center justify-center overflow-hidden"
      >
        <motion.div
          drag={count > 1 ? 'x' : false}
          dragConstraints={{ left: 0, right: 0 }}
          dragElastic={0.14}
          onDragEnd={handleDragEnd}
          className="relative w-full h-full flex items-center justify-center touch-pan-y cursor-grab active:cursor-grabbing preserve-3d"
        >
          {featuredProducts.map((product, index) => {
            const offset = getRelativeOffset(index);
            const absOffset = Math.abs(offset);

            // Only render visible neighbor window for ultra-smooth frame rates
            if (absOffset > 2 && count > 5) return null;

            const isCenter = offset === 0;
            const hasVariants = Boolean(
              product.has_variants && product.variants && product.variants.length > 0
            );
            const totalStock = getProductTotalStock(product);
            const isOutOfStock = totalStock <= 0;
            const priceDisplay = getProductPriceDisplay(product);
            const imageFailed = failedImageIds.has(product.id);

            // Polaroid editorial tilt + 3D coverflow transforms (compositor-only)
            const xOffset = offset === 0 ? 0 : offset * (absOffset === 1 ? 210 : 355);
            const rotateY = prefersReducedMotion ? 0 : offset * -16;
            const rotateZ = prefersReducedMotion ? 0 : offset === 0 ? 0 : offset > 0 ? 2.5 : -2.5;
            const scale = isCenter ? 1 : absOffset === 1 ? 0.84 : 0.7;
            const opacity = isCenter ? 1 : absOffset === 1 ? 0.88 : 0.42;
            const zIndex = 30 - absOffset * 10;

            return (
              <motion.article
                key={product.id}
                initial={false}
                animate={{
                  x: xOffset,
                  scale,
                  opacity,
                  rotateY,
                  rotateZ,
                  zIndex,
                }}
                transition={
                  prefersReducedMotion
                    ? { duration: 0.15 }
                    : { type: 'spring', stiffness: 260, damping: 28, mass: 0.9 }
                }
                style={{ zIndex }}
                onClick={() => {
                  if (isCenter) {
                    onOpenDetail(product);
                  } else {
                    setActiveIndex(index);
                  }
                }}
                className={`absolute w-[258px] sm:w-[292px] bg-white rounded-[24px] p-3.5 pb-5 border transition-shadow duration-300 cursor-pointer ${
                  isCenter
                    ? 'border-[#DFD6C9] shadow-[0_24px_55px_-20px_rgba(38,35,32,0.28)]'
                    : 'border-[#EAE3D8] shadow-[0_14px_30px_-18px_rgba(38,35,32,0.2)]'
                }`}
              >
                {/* Polaroid Photo Window */}
                <div className="relative aspect-square w-full rounded-[16px] bg-[#F5F1EB] overflow-hidden flex items-center justify-center p-4">
                  {product.main_image_url && !imageFailed ? (
                    <img
                      src={product.main_image_url}
                      alt={product.name}
                      draggable={false}
                      referrerPolicy="no-referrer"
                      onError={() => {
                        setFailedImageIds((prev) => {
                          const next = new Set(prev);
                          next.add(product.id);
                          return next;
                        });
                      }}
                      className={`w-full h-full object-contain transition-transform duration-500 ${
                        isCenter ? 'scale-105' : 'scale-100'
                      }`}
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-2 text-[#9B9185]">
                      <PackageCheck className="w-11 h-11 stroke-[1.5]" />
                      <span className="text-[11px] font-medium text-center px-3 line-clamp-2">
                        {product.name}
                      </span>
                    </div>
                  )}

                  {/* Gentle tape accent only on active Polaroid card */}
                  {isCenter && (
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute -top-1 left-1/2 -translate-x-1/2 w-16 h-4 rounded-sm bg-[#EFE6D5]/75 backdrop-blur-xs -rotate-1"
                    />
                  )}
                </div>

                {/* Polaroid Caption Footer */}
                <div className="pt-3.5 px-1 flex flex-col gap-1.5">
                  <div className="flex items-center gap-1.5 text-[11px] text-[#7A7268] truncate">
                    <span className="truncate">{product.category || 'Koleksi Pilihan'}</span>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0 tabular-nums">
                      {isOutOfStock
                        ? 'Stok habis'
                        : hasVariants
                        ? `${product.variants!.length} varian`
                        : `Stok ${totalStock}`}
                    </span>
                  </div>

                  <h4 className="font-editorial text-base sm:text-[17px] font-semibold text-[#262320] leading-snug line-clamp-1">
                    {product.name}
                  </h4>

                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-sm sm:text-base font-bold text-emerald-700 tabular-nums">
                      {priceDisplay}
                    </span>
                    <span className="text-[11px] font-semibold text-[#6F675E] inline-flex items-center gap-0.5 whitespace-nowrap">
                      {isCenter ? (
                        <>
                          Detail
                          <ArrowUpRight className="w-3.5 h-3.5 text-emerald-700" />
                        </>
                      ) : (
                        'Geser'
                      )}
                    </span>
                  </div>
                </div>
              </motion.article>
            );
          })}
        </motion.div>
      </div>

      {/* Synchronized Active Product Action Strip & Pagination */}
      <div className="mt-4 flex flex-col sm:flex-row items-center justify-between gap-4 border-t border-[#EAE3D8] pt-4">
        {/* Progress Dots / Bars */}
        {count > 1 ? (
          <div className="flex items-center gap-1.5" role="tablist" aria-label="Pilih sorotan produk">
            {featuredProducts.map((p, idx) => {
              const active = idx === activeIndex;
              return (
                <button
                  key={p.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  aria-label={`Tampilkan ${p.name}`}
                  onClick={() => setActiveIndex(idx)}
                  className={`h-2 rounded-full transition-all duration-300 cursor-pointer ${
                    active ? 'w-7 bg-emerald-600' : 'w-2 bg-[#D6CCC0] hover:bg-[#B8AC9D]'
                  }`}
                />
              );
            })}
          </div>
        ) : (
          <div />
        )}

        {/* Direct Quick Actions for the currently centered product */}
        <div className="flex items-center gap-2.5 w-full sm:w-auto justify-center sm:justify-end">
          <button
            type="button"
            onClick={() => onOpenDetail(activeProduct)}
            className="px-4 py-2.5 rounded-xl border border-[#DFD6C9] bg-white hover:bg-[#F5F1EB] text-[#262320] text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Lihat Detail
          </button>

          <button
            type="button"
            disabled={activeOutOfStock}
            onClick={() => {
              if (activeHasVariants) {
                onOpenDetail(activeProduct);
              } else {
                onAddToCart(activeProduct);
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white text-xs font-bold shadow-sm shadow-emerald-600/20 transition-all whitespace-nowrap shrink-0 cursor-pointer disabled:bg-[#E5DFD7] disabled:text-[#8E857B] disabled:shadow-none disabled:cursor-not-allowed"
          >
            {activeHasVariants ? (
              <>
                <Layers className="w-3.5 h-3.5" />
                <span>Pilih Varian</span>
              </>
            ) : (
              <>
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>{activeOutOfStock ? 'Stok Habis' : 'Tambah ke Keranjang'}</span>
              </>
            )}
          </button>
        </div>
      </div>
    </section>
  );
};
