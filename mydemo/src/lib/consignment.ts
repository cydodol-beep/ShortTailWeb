import { percentOf } from './pricing.ts';

// Perhitungan konsinyasi untuk tampilan. Database menghitung ulang (migrasi 0900) dan menolak jika berbeda.

export type CommissionType = 'percent' | 'amount';

/** Harga setor per pcs: diskon manual, lalu harga khusus reseller, lalu diskon kontrak. */
export function settlementPrice(regular: number, contractDiscount: number, special: number | null, manual: number | null): number {
  if (manual === null && special !== null) return Math.min(special, regular);
  return regular - percentOf(regular, manual ?? contractDiscount);
}

/** Stock Balance Mode: terjual = stok awal − retur − stok akhir. */
export const soldFromBalance = (opening: number, returned: number, ending: number) => opening - returned - ending;

/** Persen dihitung dari harga eceran (keputusan pemilik); rupiah dihitung per pcs. */
export function commissionAmount(type: CommissionType, rate: number, regularPrice: number, quantity: number): number {
  return type === 'percent' ? percentOf(regularPrice * quantity, rate) : Math.round(rate * quantity);
}

export interface SoldLine {
  regularPrice: number;
  settlementPrice: number;
  sold: number;
}

export function saleTotals(lines: SoldLine[], commissions: number[]) {
  const retail = lines.reduce((s, l) => s + l.regularPrice * l.sold, 0);
  const settlement = lines.reduce((s, l) => s + l.settlementPrice * l.sold, 0);
  const commission = commissions.reduce((s, c) => s + c, 0);
  return { retail, settlement, profit: retail - settlement, commission, net: settlement - commission };
}

// --- Dokumen publik --------------------------------------------------------

interface Party {
  reseller: { name: string; phone: string | null; address: string | null; city: string | null; province: string | null };
  store: { name: string; logo_url: string | null; phone: string | null; address: string };
}
export interface ConsignmentReceipt extends Party {
  number: string;
  consignment_number: string;
  sale_date: string;
  stock_mode: boolean;
  voided: boolean;
  items: Array<{
    id: string;
    name: string;
    variant: string | null;
    batch: number;
    opening: number;
    returned: number;
    ending: number;
    sold: number;
    regular_price: number;
    settlement_price: number;
    line_total: number;
  }>;
  commissions: Array<{ source: string; name: string; variant: string | null; type: CommissionType; rate: number; quantity: number; amount: number }>;
  retail: number;
  settlement: number;
  profit: number;
  commission: number;
  total: number;
  paid: number;
  remaining: number;
  payment_method: 'cash' | 'bank_transfer' | 'qris';
  bank: { name: string | null; number: string; holder: string | null } | null;
  qris: { image_url: string; name: string | null; nmid: string | null } | null;
}
export interface ConsignmentDocument extends Party {
  number: string;
  consigned_date: string;
  due_date: string;
  default_discount: number;
  notes: string | null;
  batches: Array<{
    number: number;
    code: string;
    date: string;
    due_date: string;
    quantity: number;
    retail: number;
    net: number;
    items: Array<{ name: string; variant: string | null; sku: string | null; quantity: number; regular_price: number; discount: number; settlement_price: number }>;
  }> | null;
  return: {
    number: string;
    date: string;
    restocked: boolean;
    reason: string | null;
    voided: boolean;
    items: Array<{ name: string; variant: string | null; sku: string | null; batch: number; quantity: number }>;
  } | null;
}

export type ConsignmentLink = { kind: 'receipt'; id: string } | { kind: 'document'; id: string; batch: string | null; retur: string | null };

const RECEIPT_PARAMS = ['csg_receipt', 'consignment_receipt', 'csg_id', 'csg'];
const DOCUMENT_PARAMS = ['csg_doc', 'csg_agreement', 'csg_surat_jalan', 'consignment_doc'];

/** Tautan dokumen konsinyasi (blueprint 5.1); null jika bukan. */
export function consignmentLinkFrom(params: URLSearchParams): ConsignmentLink | null {
  for (const p of RECEIPT_PARAMS) if (params.has(p)) return { kind: 'receipt', id: params.get(p)! };
  for (const p of DOCUMENT_PARAMS)
    if (params.has(p)) return { kind: 'document', id: params.get(p)!, batch: params.get('batch'), retur: params.get('retur') };
  return null;
}
