// Salinan rumus POS (Backend/src/lib/productTitle.ts), supaya contoh di sana sama dengan yang tampil di toko. Dijaga tests/productTitle.test.ts.
/** Nama kategori di POS yang bukan kata yang dicari orang. Kategori lain dipakai apa adanya. */
const KINDS: Record<string, string> = { Goods: 'Perlengkapan', Perfume: 'Parfum', 'Dental Treats': 'Camilan Gigit', 'Food Topper': 'Topper Makanan', Tag: 'Name Tag' };
const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const tidy = (text: string) => text.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
/** Judul lengkap untuk pembeli, Google, dan AI: nama, jenis barang, dan hewannya. Kata yang sudah ada di nama tidak diulang. */
export function fullTitle(name: string, category: string | null | undefined, pets: string[], brand?: string): string {
  const own = tidy(name), base = brand && !squash(own).includes(squash(brand)) ? `${brand} ${own}` : own;
  if (!pets.length || pets.some((pet) => squash(own).includes(squash(pet)))) return base;
  const kind = category ? KINDS[category] ?? category : '', animals = pets.join(' & ');
  return kind && !squash(own).includes(squash(kind)) ? `${base} – ${kind} ${animals}` : `${base} untuk ${animals}`;
}
