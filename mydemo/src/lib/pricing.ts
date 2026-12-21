// Perhitungan keranjang untuk tampilan kasir. Database menghitung ulang semuanya
// (pos_save_order, migrasi 0600) dan menolak jika totalnya berbeda. Aturan pembulatan
// di sini harus sama: tiap diskon dibulatkan ke rupiah penuh.

export type DiscountType = 'none' | 'percent' | 'amount' | 'free';

export interface PricedLine {
  price: number;
  quantity: number;
  discountType: DiscountType;
  discountValue: number;
}

export const MAX_TIERS = 5;

/** Persen dari jumlah, dibulatkan ke rupiah. Persen dijadikan bilangan bulat agar bebas galat pecahan. */
export function percentOf(amount: number, percent: number): number {
  return Math.min(Math.round((amount * Math.round(percent * 100)) / 10000), amount);
}

/** "25% + 5%" menjadi [25, 5]. Kosong menjadi []. Input tidak valid menjadi null. */
export function parseTiers(input: string): number[] | null {
  if (input.trim() === '') return [];
  const parts = input.split('+').map((p) => p.trim().replace(/\s*%$/, '').replace(',', '.'));
  if (parts.length > MAX_TIERS || !parts.every((p) => /^\d{1,3}(\.\d{1,2})?$/.test(p))) return null;
  const tiers = parts.map(Number);
  return tiers.every((t) => t > 0 && t <= 100) ? tiers : null;
}

export function lineGross(line: PricedLine): number {
  return line.price * line.quantity;
}

export function lineDiscount(line: PricedLine): number {
  const gross = lineGross(line);
  if (line.discountType === 'free') return gross;
  if (line.discountType === 'percent') return percentOf(gross, line.discountValue);
  if (line.discountType === 'amount') return Math.min(Math.round(line.discountValue), gross);
  return 0;
}

/** Diskon di atas batas persen toko perlu persetujuan. Tepat di batas masih boleh. */
export function discountNeedsApproval(subtotal: number, discount: number, limitPercent: number): boolean {
  return discount * 100 > limitPercent * subtotal;
}

export function priceCart(lines: PricedLine[], tiers: number[]) {
  const subtotal = lines.reduce((sum, l) => sum + lineGross(l), 0);
  const itemDiscount = lines.reduce((sum, l) => sum + lineDiscount(l), 0);
  let net = subtotal - itemDiscount;
  for (const tier of tiers) net -= percentOf(net, tier);
  return { subtotal, itemDiscount, globalDiscount: subtotal - itemDiscount - net, net };
}
