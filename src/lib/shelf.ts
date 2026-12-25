import type { Product } from '../types';
import { getProductTotalStock } from './utils';

/** Urutan rak toko (id produk): berfoto dan ada stok, lalu stok habis, lalu tanpa foto. Tiap kelompok diacak, kategorinya terbagi rata. */
export function arrangeShelf(products: Product[], withoutPhoto: Set<string>): string[] {
  const groups = new Map<string, { tier: number; items: Product[] }>();
  for (const p of products) {
    const tier = withoutPhoto.has(p.id) ? 2 : getProductTotalStock(p) > 0 ? 0 : 1;
    const key = `${tier}|${p.category ?? ''}`;
    if (!groups.has(key)) groups.set(key, { tier, items: [] });
    groups.get(key)!.items.push(p);
  }
  return [...groups.values()]
    .flatMap(({ tier, items }) => {
      const start = Math.random();
      // Jarak antarproduk sekategori dibuat sama, supaya kategori besar tidak menumpuk di satu tempat.
      return items
        .map((p) => ({ id: p.id, key: Math.random() }))
        .sort((a, b) => a.key - b.key)
        .map(({ id }, i) => ({ id, tier, at: (i + start) / items.length }));
    })
    .sort((a, b) => a.tier - b.tier || a.at - b.at)
    .map(({ id }) => id);
}
