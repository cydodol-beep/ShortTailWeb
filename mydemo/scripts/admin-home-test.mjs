// Uji kelompok menu admin dan logika Beranda. Pakai: node scripts/admin-home-test.mjs (Node 22.6+ membaca .ts).
import assert from 'node:assert/strict';
import { groupModules, MODULE_GROUPS, MODULES } from '../src/lib/adminModules.ts';
import { breakdown, sumCounts, todayRangeWib, UNPAID_STATUSES } from '../src/lib/overview.ts';

let n = 0;
const check = (fn) => {
  fn();
  n++;
};

check(() =>
  assert.deepEqual(
    MODULES.map((m) => m.path),
    ['kasir', 'pesanan', 'konsinyasi', 'produk', 'kategori', 'stok', 'pelanggan', 'anabul', 'pengaturan', 'pengiriman', 'admin-roles', 'audit'],
  ),
);
check(() => MODULES.forEach((m) => assert.ok(MODULE_GROUPS.includes(m.group), `${m.path} tanpa kelompok sah`)));
check(() => {
  const kasir = MODULES.find((m) => m.path === 'kasir');
  const pelanggan = MODULES.find((m) => m.path === 'pelanggan');
  assert.deepEqual(groupModules([pelanggan, kasir]), [
    { group: 'Penjualan', items: [kasir] },
    { group: 'Pelanggan', items: [pelanggan] },
  ]);
});
check(() => assert.deepEqual(groupModules([]), []));
// 23.30 WIB tanggal 22 masih "hari ini" tanggal 22.
check(() => assert.deepEqual(todayRangeWib(new Date('2026-12-22T16:30:00Z')), { from: '2026-12-21T17:00:00.000Z', to: '2026-12-22T17:00:00.000Z' }));
// Tepat 00.00 WIB tanggal 23 sudah hari baru.
check(() => assert.equal(todayRangeWib(new Date('2026-12-22T17:00:00Z')).from, '2026-12-22T17:00:00.000Z'));
const rows = [
  { status_name: 'pending', order_count: '2' },
  { status_name: 'paid', order_count: 3 },
];
check(() => assert.equal(sumCounts(rows), 5));
check(() => assert.equal(sumCounts(rows, UNPAID_STATUSES), 2));
check(() => assert.equal(sumCounts([]), 0));

// Rincian anabul per jenis: terbanyak dulu, seri ikut urutan label, jenis bernilai 0 disembunyikan.
const labels = { cat: 'Kucing', dog: 'Anjing', bird: 'Burung', other: 'Lainnya' };
check(() =>
  assert.deepEqual(breakdown({ cat: 2, dog: 5, bird: 2, other: 0 }, labels), [
    { label: 'Anjing', count: 5 },
    { label: 'Kucing', count: 2 },
    { label: 'Burung', count: 2 },
  ]),
);
check(() => assert.deepEqual(breakdown({}, labels), []));

console.log(`OK ${n}`);
