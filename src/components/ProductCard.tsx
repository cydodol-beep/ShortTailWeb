import React, { useRef, useState } from 'react';
import { Product, ProductVariant } from '../types';
import {
  getProductPriceDisplay,
  getProductStockRangeDisplay,
  getProductTotalStock,
} from '../lib/utils';
import { Plus, Minus, ShoppingBag, Layers, PackageCheck } from 'lucide-react';
import { motion, useMotionValue, useReducedMotion, useSpring, useTransform } from 'motion/react';

interface ProductCardProps {
  product: Product;
  quantityInCart: number;
  onAddToCart: (product: Product, variant?: ProductVariant) => void;
  onUpdateQuantity: (product: Product, delta: number) => void;
  onOpenDetail: (product: Product) => void;
}

const MAX_TILT_DEG = 6.5;

export const ProductCard: React.FC<ProductCardProps> = React.memo(({
  product,
  quantityInCart,
  onAddToCart,
  onUpdateQuantity,
  onOpenDetail,
}) => {
  const prefersReducedMotion = useReducedMotion();
  const cardRef = useRef<HTMLDivElement>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const isHovering = useMotionValue(0);

  const smoothX = useSpring(mouseX, { stiffness: 280, damping: 24, mass: 0.6 });
  const smoothY = useSpring(mouseY, { stiffness: 280, damping: 24, mass: 0.6 });
  const smoothHover = useSpring(isHovering, { stiffness: 260, damping: 26 });

  const rotateY = useTransform(smoothX, [0, 1], [-MAX_TILT_DEG, MAX_TILT_DEG]);
  const rotateX = useTransform(smoothY, [0, 1], [MAX_TILT_DEG, -MAX_TILT_DEG]);
  const glareX = useTransform(smoothX, [0, 1], ['15%', '85%']);
  const glareY = useTransform(smoothY, [0, 1], ['10%', '90%']);
  const glareOpacity = useTransform(smoothHover, [0, 1], [0, 0.36]);
  const glareBackground = useTransform(
    [glareX, glareY],
    ([gx, gy]) =>
      `radial-gradient(240px circle at ${gx} ${gy}, rgba(255,255,255,0.92), rgba(255,255,255,0) 70%)`
  );

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || e.pointerType !== 'mouse') return;
    const rect = cardRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0 || rect.height === 0) return;
    const x = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
    const y = Math.min(1, Math.max(0, (e.clientY - rect.top) / rect.height));
    mouseX.set(x);
    mouseY.set(y);
  };

  const handlePointerEnter = (e: React.PointerEvent<HTMLDivElement>) => {
    if (prefersReducedMotion || e.pointerType !== 'mouse') return;
    isHovering.set(1);
  };

  const handlePointerLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
    isHovering.set(0);
  };

  const hasVariants = Boolean(
    product.has_variants && product.variants && product.variants.length > 0
  );
  const totalStock = getProductTotalStock(product);
  const isOutOfStock = totalStock <= 0;
  const priceDisplay = getProductPriceDisplay(product);
  const stockDisplay = getProductStockRangeDisplay(product);

  const metaParts: string[] = [];
  if (product.category) metaParts.push(product.category);
  if (product.unit_weight_grams) metaParts.push(`${product.unit_weight_grams}g`);
  if (metaParts.length === 0 && product.sku) metaParts.push(product.sku);

  return (
    <div style={{ perspective: '900px' }} className="h-full">
      <motion.article
        ref={cardRef}
        onPointerMove={handlePointerMove}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={handlePointerLeave}
        style={
          prefersReducedMotion
            ? undefined
            : {
                rotateX,
                rotateY,
                transformStyle: 'preserve-3d',
              }
        }
        whileHover={prefersReducedMotion ? undefined : { y: -4 }}
        transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
        className="relative h-full bg-white rounded-[22px] border border-[#E8E0D5] shadow-[0_8px_24px_-16px_rgba(38,35,32,0.18)] hover:shadow-[0_22px_38px_-18px_rgba(38,35,32,0.28)] hover:border-[#D6CBBB] transition-[border-color,box-shadow] duration-200 flex flex-col justify-between p-2.5 pb-3.5 group overflow-hidden"
      >
        {/* Subtle tactile paper sheen on desktop mouse hover */}
        {!prefersReducedMotion && (
          <motion.div
            aria-hidden="true"
            style={{ opacity: glareOpacity, background: glareBackground }}
            className="pointer-events-none absolute inset-0 z-10 rounded-[22px]"
          />
        )}

        <div>
          {/* Polaroid Photo Box */}
          <div
            onClick={() => onOpenDetail(product)}
            className="relative bg-[#F5F1EB] aspect-square w-full rounded-[14px] flex items-center justify-center p-3.5 cursor-pointer overflow-hidden"
          >
            {product.main_image_url && !imageFailed ? (
              <img
                src={product.main_image_url}
                alt={product.name}
                className="object-contain w-full h-full group-hover:scale-107 transition-transform duration-300 ease-out"
                loading="lazy"
                decoding="async"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
              />
            ) : (
              <div className="text-[#AEA498] flex flex-col items-center justify-center gap-1.5">
                <PackageCheck className="w-10 h-10 stroke-[1.4]" />
                <span className="text-[10px] font-medium text-center px-2 line-clamp-2">
                  {product.name}
                </span>
              </div>
            )}

            {/* Single quiet corner status tag (no badge sandwich) */}
            {product.coming_soon ? (
              <span className="absolute inset-x-0 top-1/2 -translate-y-1/2 -rotate-6 py-1.5 bg-amber-400 text-[#262320] text-xs font-extrabold text-center tracking-wide shadow">Coming Soon</span>
            ) : (isOutOfStock || hasVariants) && (
              <span
                className={`absolute top-2.5 left-2.5 px-2 py-0.5 rounded-md text-[10px] font-semibold tracking-tight ${
                  isOutOfStock
                    ? 'bg-rose-600/95 text-white'
                    : 'bg-white/92 backdrop-blur-xs text-[#262320] border border-[#E5DDD2]'
                }`}
              >
                {isOutOfStock ? 'Habis' : `${product.variants!.length} varian`}
              </span>
            )}
          </div>

          {/* Editorial Unboxed Metadata & Title */}
          <div
            onClick={() => onOpenDetail(product)}
            className="px-1.5 pt-3 space-y-1 cursor-pointer"
          >
            {metaParts.length > 0 && (
              <div className="flex items-center gap-1.5 text-[11px] text-[#7A7268] truncate">
                {metaParts.map((part, i) => (
                  <React.Fragment key={`${part}-${i}`}>
                    {i > 0 && <span aria-hidden="true">·</span>}
                    <span className="truncate">{part}</span>
                  </React.Fragment>
                ))}
              </div>
            )}

            <h3 className="font-semibold text-[#262320] group-hover:text-emerald-800 transition-colors text-sm sm:text-[15px] leading-snug line-clamp-2 min-h-[2.5rem]">
              {product.name}
            </h3>

            {!product.coming_soon && <p className="text-[11px] text-[#8E857B] tabular-nums">
              {stockDisplay}
            </p>}
          </div>
        </div>

        {/* Price & Action Footer */}
        {!product.coming_soon && <div className="px-1.5 pt-3 mt-2.5 border-t border-[#F0EAE2] flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <span className="text-xs sm:text-sm font-bold text-emerald-700 block leading-tight tabular-nums">
              {priceDisplay}
            </span>
          </div>

          <div className="shrink-0 ml-auto">
            {hasVariants ? (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                onClick={() => onOpenDetail(product)}
                disabled={isOutOfStock}
                className="flex items-center gap-1 bg-[#262320] hover:bg-emerald-700 text-white px-2.5 py-2 rounded-xl text-[11px] font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:bg-[#E7E1D9] disabled:text-[#978E84] disabled:cursor-not-allowed"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Pilih</span>
              </motion.button>
            ) : quantityInCart > 0 ? (
              <div className="flex items-center gap-1 bg-emerald-50 border border-emerald-200 rounded-xl p-0.5">
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                  onClick={() => onUpdateQuantity(product, -1)}
                  aria-label="Kurangi jumlah"
                  className="w-7 h-7 bg-white hover:bg-emerald-100 text-emerald-800 rounded-lg flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </motion.button>
                <span className="w-5 text-center font-bold text-xs text-emerald-900 tabular-nums">
                  {quantityInCart}
                </span>
                <motion.button
                  type="button"
                  whileTap={prefersReducedMotion ? undefined : { scale: 0.88 }}
                  onClick={() => onUpdateQuantity(product, 1)}
                  disabled={quantityInCart >= product.stock_quantity}
                  aria-label="Tambah jumlah"
                  className="w-7 h-7 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40"
                >
                  <Plus className="w-3.5 h-3.5" />
                </motion.button>
              </div>
            ) : (
              <motion.button
                type="button"
                whileTap={prefersReducedMotion ? undefined : { scale: 0.94 }}
                onClick={() => onAddToCart(product)}
                disabled={isOutOfStock}
                className="flex items-center gap-1 bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white px-2.5 sm:px-3 py-2 rounded-xl text-[11px] font-semibold shadow-xs shadow-emerald-600/20 transition-colors whitespace-nowrap cursor-pointer disabled:bg-[#E7E1D9] disabled:text-[#978E84] disabled:shadow-none disabled:cursor-not-allowed"
              >
                <ShoppingBag className="w-3.5 h-3.5" />
                <span>Tambah</span>
              </motion.button>
            )}
          </div>
        </div>}
      </motion.article>
    </div>
  );
});
