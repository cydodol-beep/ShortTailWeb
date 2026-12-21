// Uji hitungan dokumen Fase 7 (tanpa paket tambahan). Pakai: node scripts/documents-test.mjs
import assert from 'node:assert/strict';
import { paginate } from '../src/lib/printPagination.ts';
import { cleanOrderNotes, isSameRecipient, maskPhone } from '../src/lib/format.ts';

const rows = (n, h = 10) => Array(n).fill(h);
const sum = (a) => a.reduce((x, y) => x + y, 0);

// Otomatis: tidak ada halaman terakhir yang hampir kosong.
assert.deepEqual(paginate(rows(5), 100, 60, null), [5]);
assert.deepEqual(paginate(rows(11), 100, 100, null), [5, 6]);
assert.deepEqual(paginate(rows(0), 100, 60, null), [0]);
assert.deepEqual(paginate(rows(3), 100, 5, null), [3, 0], 'bagian total sendirian jika tidak muat');
// Jumlah tetap.
assert.deepEqual(paginate(rows(23), 1000, 1000, 10), [10, 10, 3]);
assert.deepEqual(paginate(rows(10), 50, 50, 10), [5, 5], 'tinggi halaman tetap dihormati');
assert.deepEqual(paginate(rows(5), 100, 30, 5), [3, 2], 'total tidak muat: baris belakang pindah');
assert.deepEqual(paginate(rows(0), 100, 60, 5), [0]);

// Acak: semua baris tercetak sekali dan tidak ada halaman yang meluap.
for (let t = 0; t < 5000; t++) {
  const heights = Array.from({ length: Math.floor(Math.random() * 60) }, () => 5 + Math.random() * 40);
  const capacity = 60 + Math.random() * 300;
  const last = 45 + Math.random() * (capacity - 45);
  const perPage = Math.random() < 0.5 ? null : 1 + Math.floor(Math.random() * 15);
  const pages = paginate(heights, capacity, last, perPage);
  assert.equal(sum(pages), heights.length);
  let i = 0;
  pages.forEach((n, p) => {
    const used = sum(heights.slice(i, i + n));
    i += n;
    assert.ok(used <= (p === pages.length - 1 ? last : capacity) + 1e-6, `meluap: ${JSON.stringify({ pages, p, used, capacity, last, perPage })}`);
    if (perPage) assert.ok(n <= perPage);
  });
}

assert.equal(cleanOrderNotes('Bungkus kado [margin 40%] ya\n\n[cek\nstok]'), 'Bungkus kado ya');
assert.equal(cleanOrderNotes('Halo [lupa ditutup, rahasia'), 'Halo');
assert.equal(cleanOrderNotes(null), '');
assert.equal(maskPhone('6281234567890'), '6281*****7890');
assert.equal(maskPhone('12345678'), '********');

const budi = { name: 'Budi  Santoso', phone: '0812-3456-7890' };
assert.ok(isSameRecipient([budi, { name: 'budi santoso', phone: '+62 81234567890' }]));
assert.ok(!isSameRecipient([budi, { name: 'Budi Santoso', phone: '081234567891' }]));
assert.ok(!isSameRecipient([budi, { name: 'Budi', phone: budi.phone }]));
assert.ok(!isSameRecipient([{ name: null, phone: null }, { name: null, phone: null }]), 'pembeli umum tidak boleh digabung');
console.log('Uji dokumen lulus');
