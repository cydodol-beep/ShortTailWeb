import type { Category, Product } from '../types';
import { fullTitle } from './productTitle';

export interface PetSection { type: string; label: string; slug: string; sort_order: number; is_active: boolean; show_goods_room?: boolean }
export interface Brand { id: string; name?: string; is_active: boolean }

/** Merek sendiri tidak ditulis di judul: "ShortTail.id" sudah ada di mana-mana. */
const SHORTTAIL = '5a0e7a11-0000-4000-8000-000000000001';
const ALIAS: Record<string, string> = { anjing: 'dog', kucing: 'cat', kuda: 'horse', burung: 'bird', kelinci: 'rabbit', reptil: 'reptile' };
const code = (type: string) => { const t = type.trim().toLowerCase(); return ALIAS[t] ?? t; };
const suits = (p: Product, type: string) => !!p.for_pets?.some((t) => code(t) === code(type));

/** Membuang produk merek mati dan menandai produk yang semua hewannya mati. null: gagal dibaca, aturannya tidak dipakai. Yang tidak dikenal tetap dijual. */
export function offered(products: Product[], sections: PetSection[] | null, brands: Brand[] | null): Product[] {
  const off = new Set(brands?.filter((b) => !b.is_active).map((b) => b.id));
  const asleep = new Set(sections?.filter((s) => !s.is_active).map((s) => code(s.type)));
  return products.filter((p) => !off.has(p.brand_id ?? '')).map((p) => (p.for_pets?.length && p.for_pets.every((t) => asleep.has(code(t))) ? { ...p, coming_soon: true } : p));
}

/** Produk untuk satu hewan. null: semua yang dijual, tanpa Coming Soon. */
export const forSection = (products: Product[], type: string | null): Product[] => products.filter((p) => (type ? suits(p, type) : !p.coming_soon));

/** Hewan dari tautan `?hewan=kucing`. */
export function sectionFromUrl(search: string, sections: PetSection[] | null): string | null {
  const asked = code(new URLSearchParams(search).get('hewan') ?? '');
  return (asked && sections?.find((s) => code(s.slug) === asked || code(s.type) === asked)?.type) || null;
}

/** Hewan di daftar POS untuk satu jenis, walau kodenya ditulis dalam bahasa Indonesia. */
export const sectionOf = (sections: PetSection[] | null, type?: string) => (type && sections?.find((s) => code(s.type) === code(type))) || undefined;

/** Hewan yang langsung terpilih: semua anabul pelanggan sejenis dan hewannya menyala. */
export function sectionFor(pets: { type?: string }[] | undefined, sections: PetSection[] | null): string | null {
  const kinds = new Set(pets?.map((p) => code(String(p?.type ?? ''))));
  return (kinds.size === 1 && sections?.find((s) => s.is_active && kinds.has(code(s.type)))?.type) || null;
}

export const inCategory = (p: Product, c: Category) => p.category_id === c.id || p.category === c.name;
/** Kategori yang ada isinya. */
export const shownCategories = (categories: Category[], products: Product[]) => categories.filter((c) => products.some((p) => inCategory(p, c)));

/** "Anjing & Kucing": hewan yang cocok, memakai nama dari POS. */
export const suitsLabel = (p: Product, sections: PetSection[] | null) => (sections ?? []).filter((s) => suits(p, s.type)).map((s) => s.label).join(' & ');

/** Judul lengkap untuk jendela produk dan pencarian. Keranjang dan pesanan tetap memakai product.name. */
export function titleOf(p: Product, sections: PetSection[] | null, brands: Brand[] | null, categories: Category[]): string {
  const fits = (sections ?? []).filter((s) => suits(p, s.type)), awake = fits.filter((s) => s.is_active);
  return fullTitle(p.name, categories.find((c) => c.id === p.category_id)?.name ?? p.category, (awake.length ? awake : fits).map((s) => s.label), p.brand_id === SHORTTAIL ? undefined : brands?.find((b) => b.id === p.brand_id)?.name);
}
