// Logika Beranda admin. Tanpa import supaya bisa diuji langsung dengan Node.

/** Status pesanan yang masih menunggu pembayaran. */
export const UNPAID_STATUSES = ['quot/unpaid', 'pending'];

const WIB_MS = 7 * 60 * 60 * 1000; // WIB = UTC+7, tanpa musim panas.
const DAY_MS = 24 * 60 * 60 * 1000;

/** Rentang "hari ini" menurut WIB, apa pun zona waktu browser. */
export function todayRangeWib(now: Date): { from: string; to: string } {
  const start = Math.floor((now.getTime() + WIB_MS) / DAY_MS) * DAY_MS - WIB_MS;
  return { from: new Date(start).toISOString(), to: new Date(start + DAY_MS).toISOString() };
}

/** Jumlah pesanan dari hasil order_status_counts; bila `statuses` diisi, hanya status itu. */
export function sumCounts(rows: { status_name: string; order_count: number | string }[], statuses?: string[]): number {
  return rows.filter((r) => !statuses || statuses.includes(r.status_name)).reduce((sum, r) => sum + Number(r.order_count), 0);
}

/** Jumlah per kunci jadi daftar berlabel: terbanyak dulu, seri ikut urutan `labels`, nilai 0 dibuang. */
export function breakdown(counts: Record<string, number>, labels: Record<string, string>): { label: string; count: number }[] {
  return Object.keys(labels)
    .map((k) => ({ label: labels[k], count: counts[k] ?? 0 }))
    .filter((r) => r.count > 0)
    .sort((a, b) => b.count - a.count);
}
