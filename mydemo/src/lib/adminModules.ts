// Menu admin. Dipakai sidebar dan matriks permission supaya nama dan urutannya selalu sama.
// `groups`: awalan kode permission milik menu ini. `needs`: izin dari menu lain yang dipakai layarnya.
export interface AdminModule {
  path: string;
  label: string;
  permission: string;
  groups: string[];
  needs?: string[];
}

export const MODULES: AdminModule[] = [
  { path: 'kasir', label: 'Kasir', permission: 'pos.access', groups: ['pos'], needs: ['products.view', 'categories.view', 'customers.view', 'orders.view', 'shipping.view'] },
  { path: 'pesanan', label: 'Pesanan', permission: 'orders.view', groups: ['orders'] },
  { path: 'produk', label: 'Produk', permission: 'products.view', groups: ['products'], needs: ['categories.view'] },
  { path: 'konsinyasi', label: 'Konsinyasi', permission: 'resellers.view', groups: ['resellers', 'consignment'], needs: ['customers.view', 'products.view'] },
  { path: 'kategori', label: 'Kategori', permission: 'categories.view', groups: ['categories'] },
  { path: 'stok', label: 'Stok rendah', permission: 'inventory.view', groups: ['inventory'] },
  { path: 'pengaturan', label: 'Pengaturan toko', permission: 'store_settings.view', groups: ['store_settings'] },
  { path: 'pengiriman', label: 'Pengiriman', permission: 'shipping.view', groups: ['shipping'] },
  { path: 'pelanggan', label: 'Pelanggan', permission: 'customers.view', groups: ['customers'] },
  { path: 'anabul', label: 'Anabul', permission: 'pets.view', groups: ['pets'], needs: ['customers.view'] },
  { path: 'admin-roles', label: 'Admin & role', permission: 'admin_users.view', groups: ['admin_users', 'admin_roles', 'admin_permissions'] },
  { path: 'audit', label: 'Audit log', permission: 'audit_logs.view', groups: ['audit_logs'] },
];
