import { normalizePhoneID } from './format';
import type { OrderStatus, PaymentMethod } from './orders';
import type { DiscountType } from './pricing';
import { supabase } from './supabase';
import { appPath } from '../seo/site';

// Struk digital: bentuk data dari RPC public_receipt (migrasi 0700) dan tautannya.

export interface Receipt {
  number: string;
  created_at: string;
  status: OrderStatus;
  customer: { name: string | null; phone_masked: string | null; city: string | null; province: string | null };
  items: Array<{
    name: string;
    variant: string | null;
    quantity: number;
    price: number;
    discount_type: DiscountType;
    discount_value: number;
    discount_amount: number;
    line_total: number;
  }>;
  tiers: number[];
  subtotal: number;
  item_discount: number;
  global_discount: number;
  tax_rate: number;
  tax_amount: number;
  shipping_mode: 'pickup' | 'quote' | 'manual';
  shipping_name: string | null;
  shipping_fee: number;
  cod_fee: number;
  total: number;
  paid: number;
  remaining: number;
  is_deposit: boolean;
  payment_method: PaymentMethod;
  store: { name: string; logo_url: string | null; phone: string | null; address: string; footer: string | null; items_per_page: number | null };
  /** Server mengisi keduanya hanya jika masih ada tagihan dan aturannya terpenuhi. */
  bank: { name: string | null; number: string; holder: string | null } | null;
  qris: { image_url: string; name: string | null; nmid: string | null } | null;
}

const PARAMS = ['receipt', 'e-receipt', 'order_id'];

/** Id pesanan dari ?receipt=, ?e-receipt=, atau ?order_id=; null jika bukan tautan struk. */
export function receiptIdFrom(params: URLSearchParams): string | null {
  for (const p of PARAMS) if (params.has(p)) return params.get(p);
  return null;
}

export const receiptUrl = (orderId: string) => window.location.origin + appPath(`/?receipt=${orderId}`);

export function whatsappUrl(orderId: string, number: string, phone?: string | null): string {
  const text = `Halo, ini struk pesanan ${number}:\n${receiptUrl(orderId)}`;
  return `https://wa.me/${normalizePhoneID(phone ?? '') ?? ''}?text=${encodeURIComponent(text)}`;
}

/** null = tidak ditemukan. */
export async function fetchReceipt(orderId: string): Promise<Receipt | null> {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(orderId)) return null;
  const { data, error } = await supabase.rpc('public_receipt', { p_order_id: orderId });
  if (error) throw error;
  return data as Receipt | null;
}

export function paymentState(r: Receipt): string {
  if (r.status === 'cancelled') return 'Dibatalkan';
  if (r.status === 'Retur') return 'Diretur';
  if (r.remaining === 0) return 'Lunas';
  return r.paid > 0 ? 'DP, belum lunas' : r.payment_method === 'cod' ? 'Bayar di tempat (COD)' : 'Belum dibayar';
}
