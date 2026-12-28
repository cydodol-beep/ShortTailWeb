import type { CartItem, Product, ProductVariant } from '../types';
import { customKey, type Customization } from './custom3d/rules';

/** Sisa stok varian (atau produk tanpa varian) setelah dikurangi semua baris di keranjang, apa pun nama tag-nya. */
export function variantLeft(cart: CartItem[], product: Product, variant?: ProductVariant): number {
  return Number((variant || product).stock_quantity) - cart
    .filter((i) => i.product.id === product.id && i.selectedVariant?.id === variant?.id)
    .reduce((sum, i) => sum + i.quantity, 0);
}

export function cartTotal(cart: CartItem[]): number {
  return cart.reduce((sum, i) => sum + Number(i.selectedVariant ? i.selectedVariant.price_adjustment : i.product.base_price) * i.quantity, 0);
}

/** Berapa lagi baris ini bisa ditambah; stok tambahannya ikut membatasi. */
export function stockLeft(cart: CartItem[], item: CartItem): number {
  return Math.min(...cart
    .filter((i) => i.id === item.id || i.parentId === item.id)
    .map((i) => variantLeft(cart, i.product, i.selectedVariant)));
}

export function removeLine(cart: CartItem[], id: string): CartItem[] {
  return cart.filter((i) => i.id !== id && i.parentId !== id);
}

/** Mengubah jumlah satu baris beserta tambahannya. */
export function changeQty(cart: CartItem[], id: string, delta: number): CartItem[] {
  const item = cart.find((i) => i.id === id);
  if (!item || (delta > 0 && stockLeft(cart, item) < delta)) return cart;
  const quantity = item.quantity + delta;
  if (quantity <= 0) return removeLine(cart, id);
  return cart.map((i) => (i.id === id || i.parentId === id ? { ...i, quantity } : i));
}

/** Baris untuk pesanan: tag yang nama dan variannya sama disatukan, karena staf tidak bisa membedakannya saat mengemas. */
export function orderLines(cart: CartItem[]): CartItem[] {
  const lines: CartItem[] = [];
  for (const item of cart) {
    const same = item.customization && lines.find((l) => l.product.id === item.product.id
      && l.selectedVariant?.id === item.selectedVariant?.id && customKey(l.customization) === customKey(item.customization));
    if (same) same.quantity += item.quantity;
    else lines.push({ ...item });
  }
  return lines;
}

/** Keranjang dikembalikan apa adanya bila stok tidak cukup. */
export function addTag(cart: CartItem[], product: Product, variant: ProductVariant | undefined, customization: Customization, addons: ProductVariant[]): CartItem[] {
  const id = [product.id, variant?.id || 'base', customization.name, ...addons.map((a) => a.id).sort()].join('-');
  if (cart.some((i) => i.id === id)) return changeQty(cart, id, 1);
  if ([variant, ...addons].some((v) => variantLeft(cart, product, v) < 1)) return cart;
  return [
    ...cart,
    { id, product, selectedVariant: variant, quantity: 1, customization },
    ...addons.map((a) => ({
      id: `${id}+${a.id}`, parentId: id, product, selectedVariant: a, quantity: 1,
      customization: { name: customization.name, model: customization.model, addon: true as const },
    })),
  ];
}
