// Aturan bersama Custom 3D. Folder ini sama persis di Backend dan Frontpage; ubah keduanya (dijaga tests/custom3d-rules.test.ts).

/** Tempat nama pada model, dalam mm. height = tinggi huruf kapital; stretch = lebar huruf dibanding font bawaan. */
export interface NameBox { part: string; center: [number, number, number]; height: number; depth: number; maxWidth: number; stretch: number }
export type VariantSetting = { colors: Record<string, string> } | { addon: true };
export interface Custom3DConfig {
  maxLetters: number;
  parts: { id: string; label: string }[];
  customerParts: string[];
  nameBox: NameBox | null;
  sampleName: string;
  /** Kunci: id varian, atau 'base' bila produk tanpa varian. */
  variants: Record<string, VariantSetting>;
}
export interface Product3D {
  product_id: string;
  enabled: boolean;
  model_version: number;
  model_path: string;
  config: Custom3DConfig;
  source_name: string;
  source_sha256: string;
  print_width_mm?: number | null; // kosong = pakai lebar model
  two_line_size_pct?: number | null; // kosong = hanya satu baris
  two_line_shift_mm?: number | null; // positif = naik
  // Contoh halaman tag. Tidak ada (SQL belum dijalankan) = menyala dengan kalimat dan foto bawaan.
  show_lost_found_sample?: boolean;
  show_passport_sample?: boolean;
  lost_found_sample_note?: string | null;
  passport_sample_note?: string | null;
  sample_photo_url?: string | null;
}
export interface Customization { name: string; model: number; colors?: Record<string, string>; addon?: true }
export interface LineRef { order_item_id?: string | null; product_id?: string | null; variant_id?: string | null; customization?: Customization | null }

export const MAX_LETTERS = 20;

/** Halaman yang muncul saat tag ditempel ke HP. kind dipakai di link ?contoh=. */
export const TAG_SAMPLES = [
  { kind: 'tag', label: 'Lost & Found', show: 'show_lost_found_sample', note: 'lost_found_sample_note', text: 'Muncul saat tag ditempel ke HP, supaya penemu bisa langsung menghubungi Anda.' },
  { kind: 'passport', label: 'Anabul Passport', show: 'show_passport_sample', note: 'passport_sample_note', text: 'Kartu perkenalan anabul Anda, dengan tombol untuk menghubungi Anda.' },
] as const;
export type SampleKind = (typeof TAG_SAMPLES)[number]['kind'];

// Dua baris ditulis "ABU / ABU". Garis miring tidak bisa diketik di nama, jadi selalu bisa dipisah lagi.
export const joinLines = (top: string, bottom: string) => [top, bottom].filter(Boolean).join(' / ');
export const splitLines = (name: string) => name.split(' / ');

/** Selagi diketik: spasi di akhir dibiarkan, supaya "SI LUNA" bisa ditulis. */
export function typingTagName(raw: string, max: number): string {
  return raw.toUpperCase().replace(/[^A-Z0-9 ]/g, '').replace(/ +/g, ' ').trimStart().slice(0, max);
}

export function cleanTagName(raw: string, max: number): string {
  return typingTagName(raw, max).trim();
}

/** Nama dari profil, disesuaikan dengan tag: utuh, satu kata per baris, atau dipotong. */
export function fitTagName(raw: string, max: number, twoLines: boolean): [string, string] {
  const whole = cleanTagName(raw.normalize('NFD'), Infinity);
  const [first, ...rest] = whole.split(' ');
  if (whole.length > max && twoLines && rest.length) return [first.slice(0, max), cleanTagName(rest.join(' '), max)];
  return [cleanTagName(whole, max), ''];
}

export function customKey(c?: Customization | null): string {
  return c ? `${c.addon ? 'tambahan' : 'tag'}:${c.name}` : '';
}

export function itemLabel(variantName?: string | null, c?: Customization | null): string {
  return [variantName, c && (c.addon ? `untuk ${c.name}` : c.name)].filter(Boolean).join(' · ');
}

/** ID barang berganti setiap pesanan diedit, jadi produk, varian, dan nama ikut dibandingkan. */
export function sameOrderLine(a: LineRef, b: LineRef): boolean {
  if (a.order_item_id && a.order_item_id === b.order_item_id) return true;
  return !!a.product_id && a.product_id === b.product_id
    && (a.variant_id || null) === (b.variant_id || null)
    && customKey(a.customization) === customKey(b.customization);
}

export function variantColors(config: Custom3DConfig, id: string): Record<string, string> | null {
  const setting = config.variants[id];
  return setting && 'colors' in setting ? setting.colors : null;
}

/**
 * Varian dengan warna baru di satu part; warna part lain yang ditawarkan ke pelanggan tetap. null bila tidak dijual.
 * ids = varian yang masih ada: pengaturan bisa memuat varian yang sudah dihapus.
 */
export function pickVariant(config: Custom3DConfig, currentId: string, part: string, color: string, ids: string[]): string | null {
  const current = variantColors(config, currentId);
  return ids.find((id) => {
    const colors = variantColors(config, id);
    return colors?.[part] === color && (!current || config.customerParts.every((p) => p === part || colors[p] === current[p]));
  }) ?? null;
}

/** Warna yang dijual untuk satu part, tanpa pengulangan. */
export function partColors(config: Custom3DConfig, part: string, ids: string[]): string[] {
  return [...new Set(ids.flatMap((id) => variantColors(config, id)?.[part] || []))];
}

/** Alasan pengaturan belum boleh diaktifkan; kosong berarti siap. */
export function configIssues(config: Custom3DConfig, variants: { id: string; variant_name: string }[]): string[] {
  const issues: string[] = [];
  if (!Number.isInteger(config.maxLetters) || config.maxLetters < 1 || config.maxLetters > MAX_LETTERS) {
    issues.push(`Maksimal huruf harus 1 sampai ${MAX_LETTERS}.`);
  }
  if (!config.nameBox) issues.push('Part untuk nama belum dipilih.');
  const list = variants.length ? variants : [{ id: 'base', variant_name: 'Produk' }];
  for (const v of list) {
    const setting = config.variants[v.id];
    if (!setting) { issues.push(`${v.variant_name}: warna belum diatur.`); continue; }
    if ('addon' in setting) continue;
    const kosong = config.parts.filter((p) => !setting.colors[p.id]).map((p) => p.label);
    if (kosong.length) issues.push(`${v.variant_name}: warna ${kosong.join(', ')} belum diatur.`);
  }
  if (issues.length) return issues;
  const seen = new Map<string, string>();
  for (const v of list) {
    const colors = variantColors(config, v.id);
    if (!colors) continue;
    const key = config.customerParts.map((p) => colors[p]).join();
    if (seen.has(key)) issues.push(`${seen.get(key)} dan ${v.variant_name}: warnanya sama, jadi pelanggan tidak bisa membedakannya.`);
    seen.set(key, v.variant_name);
  }
  if (!list.some((v) => variantColors(config, v.id))) issues.push('Belum ada varian warna; semuanya tambahan.');
  return issues;
}

/** 33.5 (milimeter model) menjadi "±3,4 cm". */
export const widthLabel = (mm: number) => `±${String(Math.round(mm) / 10).replace('.', ',')} cm`;

/** Isian "3,5" (cm) menjadi 35 (mm). Kosong = null (pakai lebar model); tidak sah = undefined. */
export function widthFromCm(text: string): number | null | undefined {
  const value = text.trim();
  if (!value) return null;
  if (!/^\d{1,2}([.,]\d{1,2})?$/.test(value)) return undefined;
  const mm = Math.round(Number(value.replace(',', '.')) * 100) / 10;
  return mm >= 5 && mm <= 300 ? mm : undefined;
}

/** Isian angka admin; undefined bila bukan angka, di luar rentang, atau desimalnya terlalu banyak. */
export function numberIn(text: string, min: number, max: number, decimals = 0): number | undefined {
  const value = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(value) || (value.split('.')[1] || '').length > decimals) return undefined;
  return Number(value) >= min && Number(value) <= max ? Number(value) : undefined;
}

/** Garis ukuran penuh sampai tag diputar 45°, lalu memudar dan hilang di 70°. */
export const rulerOpacity = (degrees: number) => Math.min(1, Math.max(0, (70 - degrees) / 25));
