// Status pesanan (blueprint 5.3). Nilai harus sama persis dengan CHECK di migrasi 0600.
export const ORDER_STATUSES = [
  'quot/unpaid',
  'pending',
  'paid',
  'Partial/Batch packed',
  'packed',
  'shipped',
  'completed',
  'konsinyasi',
  'cancelled',
  'Retur',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

// Salinan order_status_can_move() (versi migrasi 0700) untuk mengisi dropdown. Database tetap yang memutuskan;
// scripts/db/orders-test.mjs memastikan keduanya sama.
export const STATUS_MOVES: Partial<Record<OrderStatus, OrderStatus[]>> = {
  'quot/unpaid': ['pending', 'paid', 'packed'],
  pending: ['quot/unpaid', 'paid', 'packed'],
  paid: ['packed', 'shipped', 'completed'],
  packed: ['shipped', 'completed'],
  shipped: ['completed'],
};

export const EDITABLE: readonly OrderStatus[] = ['quot/unpaid', 'pending', 'paid'];
/** Bisa dibatalkan. Status ini juga masih butuh tindakan, jadi umurnya ditandai. */
export const CANCELLABLE: readonly OrderStatus[] = ['quot/unpaid', 'pending', 'paid', 'Partial/Batch packed', 'packed'];
export const RETURNABLE: readonly OrderStatus[] = ['shipped', 'completed'];

export const STATUS_COLOR: Record<OrderStatus, string> = {
  'quot/unpaid': 'bg-[#FFD23F]',
  pending: 'bg-[#E9D5FF]',
  paid: 'bg-[#6EE7B7]',
  'Partial/Batch packed': 'bg-[#DBEAFE]',
  packed: 'bg-[#93C5FD]',
  shipped: 'bg-[#0D9488] text-white',
  completed: 'bg-[#A7F3D0]',
  konsinyasi: 'bg-[#FBCFE8]',
  cancelled: 'bg-[#FF6B35]',
  Retur: 'bg-[#FDBA74]',
};

export type PaymentMethod = 'cash' | 'bank_transfer' | 'qris' | 'cod';
export const PAYMENT_LABEL: Record<PaymentMethod, string> = {
  cash: 'Tunai',
  bank_transfer: 'Transfer bank',
  qris: 'QRIS',
  cod: 'COD',
};

/** Umur pesanan: "04 days uptodate". */
export function ageLabel(createdAt: string, now = Date.now()): string {
  const days = Math.max(0, Math.floor((now - new Date(createdAt).getTime()) / 86_400_000));
  return `${String(days).padStart(2, '0')} days uptodate`;
}
