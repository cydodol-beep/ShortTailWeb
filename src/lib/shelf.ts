import type { Product } from '../types';
import { getProductTotalStock, isProductActive } from './utils';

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

/** Sampai 6 saran dari rak: berfoto, dijual, dan ada stok. Yang sekategori dengan `like` didahulukan. */
export function picksFor(shelved: Product[], withoutPhoto: Set<string>, like?: Product): Product[] {
  const ready = shelved.filter((p) => p.id !== like?.id && isProductActive(p) && !withoutPhoto.has(p.id) && getProductTotalStock(p) > 0);
  const related = (p: Product) => !!like?.category && p.category === like.category;
  return [...ready.filter(related), ...ready.filter((p) => !related(p))].slice(0, 6);
}
