// Menu admin. Dipakai sidebar dan matriks permission supaya nama dan urutannya selalu sama.
// `groups`: awalan kode permission milik menu ini. `needs`: izin dari menu lain yang dipakai layarnya.
// `group`: kelompok di sidebar. Urutan MODULES mengikuti MODULE_GROUPS.
export const MODULE_GROUPS = ['Penjualan', 'Katalog', 'Pelanggan', 'Pengaturan'] as const;
export type ModuleGroup = (typeof MODULE_GROUPS)[number];

export interface AdminModule {
  path: string;
  label: string;
  permission: string;
  group: ModuleGroup;
  groups: string[];
  needs?: string[];
}

export const MODULES: AdminModule[] = [
  { path: 'kasir', label: 'Kasir', permission: 'pos.access', group: 'Penjualan', groups: ['pos'], needs: ['products.view', 'categories.view', 'customers.view', 'orders.view', 'shipping.view'] },
  { path: 'pesanan', label: 'Pesanan', permission: 'orders.view', group: 'Penjualan', groups: ['orders'] },
  { path: 'konsinyasi', label: 'Konsinyasi', permission: 'resellers.view', group: 'Penjualan', groups: ['resellers', 'consignment'], needs: ['customers.view', 'products.view'] },
  { path: 'produk', label: 'Produk', permission: 'products.view', group: 'Katalog', groups: ['products'], needs: ['categories.view'] },
  { path: 'kategori', label: 'Kategori', permission: 'categories.view', group: 'Katalog', groups: ['categories'] },
  { path: 'stok', label: 'Stok rendah', permission: 'inventory.view', group: 'Katalog', groups: ['inventory'] },
  { path: 'pelanggan', label: 'Pelanggan', permission: 'customers.view', group: 'Pelanggan', groups: ['customers'] },
  { path: 'anabul', label: 'Anabul', permission: 'pets.view', group: 'Pelanggan', groups: ['pets'], needs: ['customers.view'] },
  { path: 'pengaturan', label: 'Pengaturan toko', permission: 'store_settings.view', group: 'Pengaturan', groups: ['store_settings'] },
  { path: 'pengiriman', label: 'Pengiriman', permission: 'shipping.view', group: 'Pengaturan', groups: ['shipping'] },
  { path: 'admin-roles', label: 'Admin & role', permission: 'admin_users.view', group: 'Pengaturan', groups: ['admin_users', 'admin_roles', 'admin_permissions'] },
  { path: 'audit', label: 'Audit log', permission: 'audit_logs.view', group: 'Pengaturan', groups: ['audit_logs'] },
];

/** Menu per kelompok, urut MODULE_GROUPS. Kelompok tanpa menu dibuang. */
export function groupModules(mods: AdminModule[]): { group: ModuleGroup; items: AdminModule[] }[] {
  return MODULE_GROUPS.map((group) => ({ group, items: mods.filter((m) => m.group === group) })).filter((g) => g.items.length > 0);
}
