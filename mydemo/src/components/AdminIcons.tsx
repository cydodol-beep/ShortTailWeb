// Ikon garis satu warna untuk admin. Kunci ikon menu sama dengan `path` modulnya (lib/adminModules.ts).
const PATHS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z',
  kasir: 'M4 4h16v10H4zM8 18h8M12 14v4M7 8h4M7 11h2',
  pesanan: 'M8 4h8l1 2h3v15H4V6h3zM8 11h8M8 15h5',
  konsinyasi: 'M3 8l9-5 9 5v8l-9 5-9-5zM3 8l9 5 9-5M12 13v8',
  produk: 'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0L3 13V3h10l7.6 7.6a2 2 0 0 1 0 2.8zM7.5 7.5h.01',
  kategori: 'M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z',
  stok: 'M12 3 2 21h20zM12 10v5M12 18h.01',
  pelanggan: 'M16 20v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 20v-1a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8',
  anabul: 'M12 14c-3 0-5 2.5-5 4.5S9 21 12 21s5-.5 5-2.5S15 14 12 14M5.5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4M9.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M14.5 7a2 2 0 1 0 0-4 2 2 0 0 0 0 4M18.5 11a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  pengaturan: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M18 16v4',
  pengiriman: 'M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4',
  'admin-roles': 'M12 3 4 6v6c0 5 3.5 8 8 9 4.5-1 8-4 8-9V6zM9 12l2 2 4-4',
  audit: 'M12 8v4l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18',
  logout: 'M15 4h4a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1h-4M10 16l-4-4 4-4M6 12h10',
  approval: 'M9 12l2 2 4-4M5 4h14v16H5z',
} as const;

export type AdminIconName = keyof typeof PATHS;

export function AdminIcon({ name, className = 'size-5' }: { name: AdminIconName; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={`shrink-0 ${className}`}>
      <path d={PATHS[name]} />
    </svg>
  );
}

export const hasAdminIcon = (name: string): name is AdminIconName => name in PATHS;
