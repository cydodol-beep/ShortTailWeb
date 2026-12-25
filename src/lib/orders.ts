/** Satu baris per barang dari RPC my_orders(). */
export interface OrderRow {
  order_id: string;
  code: string | null;
  created_at: string;
  status: string;
  total: number | string;
  product_name: string | null;
  variant_name: string | null;
  tag_name: string | null;
  quantity: number | null;
  price: number | string | null;
}

export interface MyOrder {
  id: string;
  code: string | null;
  createdAt: string;
  status: string;
  total: number;
  items: { name: string; quantity: number; price: number }[];
}

export function groupOrders(rows: OrderRow[]): MyOrder[] {
  const orders = new Map<string, MyOrder>();
  for (const r of rows) {
    const order = orders.get(r.order_id) ?? { id: r.order_id, code: r.code, createdAt: r.created_at, status: r.status, total: Number(r.total), items: [] };
    orders.set(r.order_id, order);
    if (r.quantity === null) continue; // pesanan tanpa barang
    const detail = [r.variant_name, r.tag_name].filter(Boolean).join(', ');
    order.items.push({ name: `${r.product_name ?? 'Produk'}${detail ? ` (${detail})` : ''}`, quantity: r.quantity, price: Number(r.price) });
  }
  return [...orders.values()];
}

const STATUS: Record<string, string> = {
  pending: 'Menunggu konfirmasi',
  paid: 'Sudah dibayar',
  packed: 'Dikemas',
  'partial/batch packed': 'Dikemas sebagian',
  shipped: 'Dikirim',
  delivered: 'Selesai',
  completed: 'Selesai',
  cancelled: 'Dibatalkan',
  retur: 'Diretur',
  returned: 'Diretur',
};
export const orderStatus = (status: string) => STATUS[status.toLowerCase()] ?? status;
