// Uji Fase 8 (migrasi 0900): reseller, multi-batch, retur, Stock Balance, komisi, setoran, dokumen, izin.
// Cara pakai sama dengan orders-test.mjs: node consignment-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { randomUUID as uuid } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.argv[2];
const { settlementPrice, soldFromBalance, commissionAmount, saleTotals, consignmentLinkFrom } = await import(pathToFileURL(join(ROOT, 'src/lib/consignment.ts')).href);
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1082, (v) => v);

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${name}  [${String(detail).slice(0, 300)}]`);
  }
};
const port = 55438;
const server = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), 'st-pg-')), 'data'),
  user: 'postgres', password: 'x', port, persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {},
});
await server.initialise();
await server.start();
const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres', max: 20 });

try {
  const q = async (sql, p) => (await pool.query(sql, p)).rows;
  await pool.query(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant execute on functions to anon, authenticated;`);
  const dir = join(ROOT, 'supabase/migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && !f.includes('media_buckets')).sort();
  for (let i = 0; i < 2; i++) for (const f of files) await pool.query(readFileSync(join(dir, f), 'utf8'));

  const mk = async (e) => (await q('insert into auth.users (email) values ($1) returning id', [e]))[0].id;
  const [master, viewer, manager, settler, plain] = [await mk('m'), await mk('v'), await mk('g'), await mk('s'), await mk('p')];
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [master]);
  // Satu role per izin, supaya tiap tindakan diuji terpisah.
  const only = async (u, role, codes) => {
    await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $2 from admin_roles where code=$3`, [u, master, role]);
    await q('delete from admin_role_permissions where role_id=(select id from admin_roles where code=$1)', [role]);
    for (const c of codes)
      await q(`insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code=$2 and p.code=$3`, [master, role, c]);
  };
  await only(manager, 'supervisor_admin', ['resellers.view', 'resellers.manage']);
  await only(settler, 'staff_admin', ['resellers.view', 'consignment.settle']);

  async function as(user, sql, params = [], dbRole = 'authenticated') {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
      await c.query(`set local role ${dbRole}`);
      const rows = (await c.query(sql, params)).rows;
      await c.query('commit');
      return { ok: true, rows };
    } catch (e) {
      await c.query('rollback');
      return { ok: false, err: e.message, code: e.code };
    } finally {
      c.release();
    }
  }
  const rpc = (user, fn, args, dbRole) => {
    const k = Object.keys(args);
    const js = (x) => x === 'p_items' || x === 'p_commissions';
    return as(user, `select ${fn}(${k.map((x, i) => `${x} => $${i + 1}${js(x) ? '::jsonb' : ''}`).join(', ')}) as r`, k.map((x) => (js(x) ? JSON.stringify(args[x]) : args[x])), dbRole);
  };
  const one = async (t, id) => (await q(`select * from ${t} where id=$1`, [id]))[0];
  const stock = async (p, v) => (await q(`select stock_quantity s from ${v ? 'product_variants' : 'products'} where id=$1`, [v ?? p]))[0].s;
  const prod = async (n, price, st, hv = false) =>
    (await q('insert into products (name, base_price, stock_quantity, has_variants) values ($1,$2,$3,$4) returning id', [n, price, st, hv]))[0].id;
  const A = await prod('Nametag', 100000, 100);
  const B = await prod('Kalung', 33333, 50);
  const V = await prod('Paspor', 40000, 10, true);
  const V1 = (await q(`insert into product_variants (product_id, variant_name, price_adjustment, stock_quantity) values ($1,'Biru',5000,10) returning id`, [V]))[0].id;
  const cust = async (n, ph, rs) => (await q(`insert into customers (name, phone, address, city, is_reseller) values ($1,$2,'Jl. Rahasia 9','Bandung',$3) returning id`, [n, ph, rs]))[0].id;
  const R = await cust('Toko Rina', '081211112222', true);
  const N = await cust('Budi Biasa', '081233334444', false);
  const today = (await q(`select (now() at time zone 'Asia/Jakarta')::date d`))[0].d;
  const day = async (n) => (await q('select $1::date + $2::int d', [today, n]))[0].d;
  const D = { start: await day(-20), mid: await day(-10), due: await day(10), due2: await day(30) };
  const it = (p, n, o = {}) => ({ product_id: p, variant_id: null, quantity: n, ...o });
  const batch = (u, a) => rpc(u, 'save_consignment_batch', { p_idempotency_key: uuid(), p_batch_date: D.start, p_due_date: D.due, ...a });
  const itemsOf = (cid) => q('select i.*, b.batch_number from consignment_items i join consignment_batches b on b.id=i.batch_id where b.consignment_id=$1 order by b.batch_number, i.line_no', [cid]);

  // --- reseller, harga khusus, komisi ------------------------------------------------
  let r = await rpc(manager, 'set_reseller_special_price', { p_customer_id: R, p_product_id: B, p_variant_id: null, p_price: 20000 });
  check('harga khusus tersimpan', r.ok, r.err);
  check('harga khusus di atas eceran ditolak', !(await rpc(manager, 'set_reseller_special_price', { p_customer_id: R, p_product_id: B, p_variant_id: null, p_price: 40000 })).ok);
  check('harga khusus tanpa varian ditolak', !(await rpc(manager, 'set_reseller_special_price', { p_customer_id: R, p_product_id: V, p_variant_id: null, p_price: 1000 })).ok);
  check('harga khusus untuk bukan reseller ditolak', !(await rpc(manager, 'set_reseller_special_price', { p_customer_id: N, p_product_id: B, p_variant_id: null, p_price: 1000 })).ok);
  r = await rpc(manager, 'set_reseller_commission', { p_customer_id: R, p_month: null, p_from_source: 'Shopee', p_commission_type: 'percent', p_rate: 5 });
  check('komisi tersimpan', r.ok, r.err);
  await rpc(manager, 'set_reseller_commission', { p_customer_id: R, p_month: null, p_from_source: 'Shopee', p_commission_type: 'percent', p_rate: 6 });
  check('komisi sumber sama diganti, bukan ganda', (await q('select commission_rate c from reseller_special_commissions')).map((x) => x.c).join() === '6');
  check('komisi persen 101 ditolak', !(await rpc(manager, 'set_reseller_commission', { p_customer_id: R, p_month: null, p_from_source: 'Tokopedia', p_commission_type: 'percent', p_rate: 101 })).ok);

  // --- kontrak dan batch ---------------------------------------------------------------
  // A: diskon kontrak 30% = 70.000; B: harga khusus 20.000; V1: diskon manual 10% = 40.500
  const first = [it(A, 10), it(B, 5), it(V, 4, { variant_id: V1, discount_percentage: 10 })];
  const net = 700000 + 100000 + 162000;
  check('bukan reseller ditolak', !(await batch(manager, { p_customer_id: N, p_items: [it(A, 1)], p_expected_net: 100000 })).ok);
  check('nilai titipan salah ditolak', (await batch(manager, { p_customer_id: R, p_default_discount: 30, p_items: first, p_expected_net: 1 })).err?.includes('berubah menjadi'));
  check('jatuh tempo sebelum titip ditolak', !(await batch(manager, { p_customer_id: R, p_items: [it(A, 1)], p_expected_net: 100000, p_due_date: await day(-30) })).ok);
  check('melebihi stok ditolak', !(await batch(manager, { p_customer_id: R, p_items: [it(A, 101)], p_expected_net: 10100000 })).ok);
  check('gagal tidak mengubah stok', (await stock(A)) === 100 && (await q('select count(*) n from consignments'))[0].n === 0);
  const key = uuid();
  const make = { p_idempotency_key: key, p_customer_id: R, p_default_discount: 30, p_items: first, p_expected_net: net };
  const twice = await Promise.all([batch(manager, make), batch(manager, make)]);
  check('kontrak dibuat, kirim ganda = satu kontrak', twice.every((x) => x.ok) && twice[0].rows[0].r === twice[1].rows[0].r && (await q('select count(*) n from consignments'))[0].n === 1, JSON.stringify(twice));
  const C = twice[0].rows[0].r;
  let c = await one('consignments', C);
  check('nomor dan total kontrak', /^KSG-\d{8}-\d{4}$/.test(c.consignment_number) && c.total_quantity === 19 && c.total_net_amount === net && c.total_retail_amount === 1000000 + 166665 + 180000 && c.status === 'active' && c.payment_status === 'pending', JSON.stringify(c));
  check('stok dipotong sekali', (await stock(A)) === 90 && (await stock(B)) === 45 && (await stock(V, V1)) === 6 && (await stock(V)) === 6);
  let its = await itemsOf(C);
  check('harga setor: kontrak, khusus, manual', its.map((x) => x.settlement_price).join() === '70000,20000,40500' && its[1].is_special_price && !its[0].is_special_price, its.map((x) => x.settlement_price).join());
  check('TS = SQL untuk harga setor', settlementPrice(100000, 30, null, null) === 70000 && settlementPrice(33333, 30, 20000, null) === 20000 && settlementPrice(45000, 30, null, 10) === 40500);
  await q('update products set base_price=120000 where id=$1', [A]);
  r = await batch(manager, { p_consignment_id: C, p_items: [it(A, 6)], p_expected_net: 84000 * 6, p_batch_date: D.mid, p_due_date: D.due2 });
  check('batch tambahan', r.ok, r.err);
  its = await itemsOf(C);
  const codes = await q('select batch_code, batch_number, due_date from consignment_batches where consignment_id=$1 order by batch_number', [C]);
  c = await one('consignments', C);
  check('kode batch unik dan jatuh tempo sendiri', codes.map((b) => b.batch_number).join() === '1,2' && codes[0].due_date === D.due && codes[1].due_date === D.due2 && codes[1].batch_code.endsWith('-B2') && c.due_date === D.due2);
  check('harga batch lama tetap', its[0].settlement_price === 70000 && its[3].settlement_price === 84000);
  const [i1, i2, i3, i4] = its.map((x) => x.id);

  // --- retur -----------------------------------------------------------------------------
  const ret = (u, a) => rpc(u, 'record_consignment_return', { p_idempotency_key: uuid(), p_consignment_id: C, p_return_date: today, ...a });
  const rk = uuid();
  r = await ret(manager, { p_idempotency_key: rk, p_items: [{ item_id: i1, quantity: 2 }] });
  const ret1 = r.rows?.[0].r;
  await ret(manager, { p_idempotency_key: rk, p_items: [{ item_id: i1, quantity: 2 }] });
  check('retur masuk stok sekali', r.ok && (await stock(A)) === 86 && (await one('consignment_items', i1)).remaining_quantity === 8, `${r.err} ${await stock(A)}`);
  r = await ret(manager, { p_items: [{ item_id: i2, quantity: 1 }], p_restock: false, p_reason: 'rusak' });
  check('retur rusak tidak masuk stok', r.ok && (await stock(B)) === 45 && (await one('consignment_items', i2)).remaining_quantity === 4, r.err);
  check('retur melebihi sisa ditolak', !(await ret(manager, { p_items: [{ item_id: i2, quantity: 5 }] })).ok);
  check('status jadi sebagian', (await one('consignments', C)).status === 'partial');
  r = await rpc(manager, 'void_consignment_return', { p_return_id: ret1, p_reason: 'salah input' });
  check('retur dibatalkan', r.ok && (await stock(A)) === 84 && (await one('consignment_items', i1)).remaining_quantity === 10, r.err);
  check('batal dua kali ditolak', !(await rpc(manager, 'void_consignment_return', { p_return_id: ret1, p_reason: 'salah input' })).ok);

  // --- penjualan langsung + komisi ----------------------------------------------------------
  const sell = (u, a) => rpc(u, 'record_consignment_sale', { p_idempotency_key: uuid(), p_consignment_id: C, p_sale_date: today, p_payment_method: 'cash', ...a });
  // Contoh pemilik: eceran 100.000, komisi 5% = 5.000 per pcs.
  check('contoh komisi pemilik', commissionAmount('percent', 5, 100000, 1) === 5000 && saleTotals([{ regularPrice: 100000, settlementPrice: 100000, sold: 1 }], [5000]).net === 95000);
  const cm = (item, qty, type, rate, src = 'Shopee') => ({ item_id: item, quantity: qty, commission_type: type, commission_rate: rate, source_name: src });
  const direct = { p_items: [{ item_id: i1, opening: 10, sold: 3 }, { item_id: i4, opening: 6, sold: 1 }], p_commissions: [cm(i1, 2, 'percent', 5), cm(i4, 1, 'amount', 1500, 'TikTok Shop')] };
  const pay = 210000 + 84000 - 10000 - 1500;
  check('total setoran salah ditolak', (await sell(settler, { ...direct, p_expected_total: 1 })).err?.includes('berubah menjadi'));
  check('stok awal basi ditolak', (await sell(settler, { p_items: [{ item_id: i1, opening: 9, sold: 1 }], p_expected_total: 70000 })).err?.includes('sudah berubah'));
  check('terjual melebihi sisa ditolak', !(await sell(settler, { p_items: [{ item_id: i1, opening: 10, sold: 11 }], p_expected_total: 770000 })).ok);
  check('komisi melebihi pcs terjual ditolak', !(await sell(settler, { p_items: [{ item_id: i1, opening: 10, sold: 1 }], p_commissions: [cm(i1, 2, 'percent', 5)], p_expected_total: 60000 })).ok);
  check('komisi melebihi nilai setor ditolak', !(await sell(settler, { p_items: [{ item_id: i1, opening: 10, sold: 1 }], p_commissions: [cm(i1, 1, 'amount', 70001)], p_expected_total: -1 })).ok);
  check('uang melebihi total ditolak', !(await sell(settler, { ...direct, p_expected_total: pay, p_paid_amount: pay + 1 })).ok);
  check('tanpa penjualan ditolak', !(await sell(settler, { p_items: [{ item_id: i1, opening: 10, sold: 0 }], p_expected_total: 0 })).ok);
  const sk = uuid();
  const sells = await Promise.all([1, 2].map(() => sell(settler, { ...direct, p_idempotency_key: sk, p_expected_total: pay, p_paid_amount: 100000 })));
  const S1 = sells[0].rows?.[0].r;
  check('setoran tersimpan sekali', sells.every((x) => x.ok && x.rows[0].r === S1) && (await q('select count(*) n from consignment_sales'))[0].n === 1, JSON.stringify(sells));
  let s = await one('consignment_sales', S1);
  check('hitungan setoran', s.total_retail_amount === 420000 && s.total_settlement_amount === 294000 && s.total_reseller_profit === 126000 && s.total_special_commission === 11500 && s.total_net_payable_to_store === pay && s.payment_status === 'partial', JSON.stringify(s));
  check('stok gudang tidak berubah oleh penjualan', (await stock(A)) === 84);
  c = await one('consignments', C);
  check('kontrak: bayar sebagian', c.payment_status === 'partial' && c.status === 'partial');

  // --- pelunasan ----------------------------------------------------------------------------
  const payIt = (u, id, amt, k = uuid()) => rpc(u, 'record_consignment_payment', { p_idempotency_key: k, p_sale_id: id, p_amount: amt, p_payment_method: 'bank_transfer' });
  check('bayar melebihi sisa ditolak', !(await payIt(settler, S1, pay - 100000 + 1)).ok);
  const pk = uuid();
  await Promise.all([payIt(settler, S1, 50000, pk), payIt(settler, S1, 50000, pk)]);
  check('pembayaran ganda dicatat sekali', (await one('consignment_sales', S1)).paid_amount === 150000);
  const race = await Promise.all([1, 2, 3].map(() => payIt(settler, S1, pay - 150000)));
  s = await one('consignment_sales', S1);
  check('pelunasan bersamaan: hanya satu', race.filter((x) => x.ok).length === 1 && s.payment_status === 'paid' && s.paid_amount === pay);
  check('riwayat pembayaran', (await q('select sum(amount) a, count(*) n from consignment_payments where consignment_sale_id=$1', [S1]))[0].a === pay);

  // --- Stock Balance Mode ---------------------------------------------------------------------
  // A batch 1: awal 7, retur 2, akhir 1 → terjual 4. V1: awal 4, retur 0, akhir 4 → 0.
  check('rumus TS', soldFromBalance(7, 2, 1) === 4);
  const bal = { p_stock_mode: true, p_items: [{ item_id: i1, opening: 7, returned: 2, ending: 1 }, { item_id: i3, opening: 4, returned: 0, ending: 4 }], p_expected_total: 280000 };
  check('akhir + retur melebihi awal ditolak', !(await sell(settler, { ...bal, p_items: [{ item_id: i1, opening: 7, returned: 5, ending: 3 }] })).ok);
  const before = await stock(A);
  r = await sell(settler, bal);
  const S2 = r.rows?.[0].r;
  check('Stock Balance tersimpan', r.ok && (await one('consignment_items', i1)).remaining_quantity === 1 && (await stock(A)) === before + 2, r.err);
  const line = (await q('select * from consignment_sale_items where consignment_sale_id=$1 order by line_no', [S2]))[0];
  check('awal, retur, akhir, terjual', [line.opening_quantity, line.quantity_returned, line.ending_quantity, line.quantity_sold].join() === '7,2,1,4');
  const linked = (await q('select id from consignment_returns where consignment_sale_id=$1', [S2]))[0].id;
  check('retur setoran tidak bisa dibatalkan terpisah', !(await rpc(manager, 'void_consignment_return', { p_return_id: linked, p_reason: 'coba coba' })).ok);

  // --- pembatalan setoran ---------------------------------------------------------------------
  await payIt(settler, S2, 80000);
  check('batal tanpa pengembalian uang ditolak', !(await rpc(settler, 'void_consignment_sale', { p_sale_id: S2, p_reason: 'salah hitung' })).ok);
  r = await rpc(settler, 'void_consignment_sale', { p_sale_id: S2, p_reason: 'salah hitung', p_refund: true });
  check('batal setoran memulihkan titipan dan stok', r.ok && (await one('consignment_items', i1)).remaining_quantity === 7 && (await stock(A)) === before, r.err);
  check('batal dua kali ditolak', !(await rpc(settler, 'void_consignment_sale', { p_sale_id: S2, p_reason: 'salah hitung', p_refund: true })).ok);
  check('bayar setoran batal ditolak', !(await payIt(settler, S2, 1000)).ok);

  // --- perebutan dan penyelesaian ---------------------------------------------------------------
  const rush = await Promise.all([1, 2, 3, 4].map(() => sell(settler, { p_items: [{ item_id: i4, opening: 5, sold: 5 }], p_expected_total: 420000, p_paid_amount: 420000 })));
  check('jual bersamaan: hanya satu', rush.filter((x) => x.ok).length === 1 && (await one('consignment_items', i4)).remaining_quantity === 0, rush.map((x) => x.err).join('|'));
  const mix = await Promise.all([ret(manager, { p_items: [{ item_id: i1, quantity: 7 }] }), sell(settler, { p_items: [{ item_id: i1, opening: 7, sold: 7 }], p_expected_total: 490000 })]);
  check('retur dan jual bersamaan: hanya satu', mix.filter((x) => x.ok).length === 1, mix.map((x) => x.err).join('|'));
  const soldAll = mix[1].ok;
  if (soldAll) await payIt(settler, mix[1].rows[0].r, 490000);
  check('reseller dengan titipan aktif tidak bisa dinonaktifkan', !(await rpc(manager, 'set_reseller_status', { p_customer_id: R, p_is_reseller: false })).ok);
  r = await sell(settler, { p_items: [{ item_id: i2, opening: 4, sold: 4 }], p_expected_total: 80000 });
  await ret(manager, { p_items: [{ item_id: i3, quantity: 4 }] });
  check('barang habis tapi belum lunas = belum selesai', (await one('consignments', C)).status === 'partial');
  await payIt(settler, r.rows[0].r, 80000);
  c = await one('consignments', C);
  check('barang habis dan lunas = selesai', c.status === 'completed' && c.payment_status === 'paid', JSON.stringify(c));
  const bal2 = await q('select bool_and(initial_quantity = sold_quantity + returned_quantity + remaining_quantity) ok, sum(remaining_quantity) s from consignment_items');
  check('rekonsiliasi barang', bal2[0].ok && bal2[0].s === 0);
  const aOut = (await q('select sum(sold_quantity) s from consignment_items where product_id=$1', [A]))[0].s;
  check('rekonsiliasi stok gudang', (await stock(A)) === 100 - aOut && (await stock(V, V1)) === 10 && (await stock(B)) === 45);
  check('selesai: status reseller bisa diubah', (await rpc(manager, 'set_reseller_status', { p_customer_id: R, p_is_reseller: false })).ok);
  await rpc(manager, 'set_reseller_status', { p_customer_id: R, p_is_reseller: true });

  // --- paritas acak TS = SQL -------------------------------------------------------------------
  let beda = 0;
  for (let n = 0; n < 40; n++) {
    const disc = Math.round(Math.random() * 6000) / 100;
    const price = settlementPrice(33333, disc, null, disc);
    const cr = await batch(manager, { p_customer_id: R, p_items: [it(B, 1, { discount_percentage: disc })], p_expected_net: price });
    if (!cr.ok) { beda++; continue; }
    const row = (await itemsOf(cr.rows[0].r))[0];
    const rate = Math.round(Math.random() * 3000) / 100 + 0.01;
    const comm = commissionAmount('percent', rate, 33333, 1);
    const sr = await sell(settler, { p_consignment_id: cr.rows[0].r, p_items: [{ item_id: row.id, opening: 1, sold: 1 }], p_commissions: [cm(row.id, 1, 'percent', rate)], p_expected_total: price - comm });
    if (row.settlement_price !== price || !sr.ok || (await one('consignment_sales', sr.rows[0].r)).total_net_payable_to_store !== price - comm) beda++;
  }
  check('40 kontrak dan komisi acak: TS = SQL persis', beda === 0, beda);

  // --- izin -------------------------------------------------------------------------------------
  const tables = ['reseller_registrations', 'reseller_special_prices', 'reseller_special_commissions', 'consignments', 'consignment_batches', 'consignment_items', 'consignment_sales', 'consignment_sale_items', 'consignment_sale_commissions', 'consignment_payments', 'consignment_returns', 'consignment_return_items'];
  for (const t of tables) {
    check(`${t}: anon ditolak`, !(await as(null, `select * from ${t}`, [], 'anon')).ok);
    check(`${t}: bukan admin kosong`, (await as(plain, `select * from ${t}`)).rows?.length === 0);
    check(`${t}: master tidak bisa menulis langsung`, !(await as(master, `delete from ${t}`)).ok);
  }
  check('pengelola hanya melihat pelanggan reseller', (await as(manager, 'select name from customers')).rows.map((x) => x.name).join() === 'Toko Rina');
  const small = { p_customer_id: R, p_items: [it(B, 1)], p_expected_net: 20000 };
  check('settler tidak bisa membuat kontrak', !(await batch(settler, small)).ok);
  check('settler tidak bisa retur', !(await ret(settler, { p_items: [{ item_id: i1, quantity: 1 }] })).ok);
  r = await batch(manager, small);
  const C2 = r.rows[0].r;
  const j1 = (await itemsOf(C2))[0].id;
  const s2 = { p_consignment_id: C2, p_items: [{ item_id: j1, opening: 1, sold: 1 }], p_expected_total: 20000 };
  check('pengelola tidak bisa menyetor', !(await sell(manager, s2)).ok && !(await payIt(manager, S1, 1)).ok && !(await rpc(manager, 'void_consignment_sale', { p_sale_id: S1, p_reason: 'coba saja', p_refund: true })).ok);
  for (const [f, a] of [['save_consignment_batch', { p_idempotency_key: uuid(), p_items: [], p_expected_net: 0, p_batch_date: today, p_due_date: today }], ['consignment_refresh', { p_consignment_id: C }], ['consignment_party', { p_consignment_id: C }], ['decide_reseller_registration', { p_id: C, p_approve: true }]])
    check(`anon tidak bisa ${f}`, !(await rpc(null, f, a, 'anon')).ok);
  check('fungsi internal tertutup untuk master', !(await rpc(master, 'consignment_refresh', { p_consignment_id: C })).ok && !(await rpc(master, 'consignment_undo_return', { p_return_id: ret1 })).ok);
  check('barang kontrak lain ditolak', !(await sell(settler, { p_items: [{ item_id: j1, opening: 1, sold: 1 }], p_expected_total: 20000 })).ok);
  check('produk titipan tidak bisa dihapus', !(await as(master, 'delete from products where id=$1', [A])).ok);
  const audits = (await q(`select distinct action a from admin_audit_logs where action like 'consignment.%' or action like 'reseller.%'`)).map((x) => x.a);
  for (const a of ['consignment.created', 'consignment.batch_added', 'consignment.returned', 'consignment.settled', 'consignment.payment', 'consignment.sale_voided', 'reseller.special_price', 'reseller.commission'])
    check(`audit ${a}`, audits.includes(a));
  const b2 = (await q('select id from consignment_batches where consignment_id=$1', [C2]))[0].id;
  check('jatuh tempo diubah', (await rpc(manager, 'set_consignment_due_date', { p_batch_id: b2, p_due_date: D.due2 })).ok && (await one('consignments', C2)).due_date === D.due2);
  check('jatuh tempo sebelum titip ditolak', !(await rpc(manager, 'set_consignment_due_date', { p_batch_id: b2, p_due_date: await day(-40) })).ok);

  // --- dokumen publik ---------------------------------------------------------------------------
  const pub = async (fn, a, u = null, rl = 'anon') => (await rpc(u, fn, a, rl)).rows?.[0].r;
  let d = await pub('public_consignment_receipt', { p_sale_id: S1 });
  check('struk = transaksi', d.total === pay && d.settlement === 294000 && d.commission === 11500 && d.profit === 126000 && d.items.reduce((x, i) => x + i.line_total, 0) === d.settlement && d.commissions.reduce((x, i) => x + i.amount, 0) === d.commission && d.remaining === 0 && d.bank === null, JSON.stringify(d));
  check('struk publik menyamarkan data', d.reseller.phone === '0812****2222' && d.reseller.address === null && !JSON.stringify(d).includes('Rahasia'), JSON.stringify(d.reseller));
  check('kunci struk', Object.keys(d).sort().join() === 'bank,commission,commissions,consignment_number,items,number,paid,payment_method,profit,qris,remaining,reseller,retail,sale_date,settlement,stock_mode,store,total,voided', Object.keys(d).sort().join());
  check('struk batal ditandai', (await pub('public_consignment_receipt', { p_sale_id: S2 })).voided);
  d = await pub('public_consignment_document', { p_consignment_id: C });
  check('perjanjian memuat semua batch', d.batches.length === 2 && d.batches.reduce((x, b) => x + b.net, 0) === (await one('consignments', C)).total_net_amount && d.return === null && d.reseller.address === null);
  check('total batch = barangnya', d.batches.every((b) => b.net === b.items.reduce((x, i) => x + i.settlement_price * i.quantity, 0) && b.quantity === b.items.reduce((x, i) => x + i.quantity, 0)));
  const bid = (await q('select id from consignment_batches where consignment_id=$1 and batch_number=2', [C]))[0].id;
  check('surat jalan satu batch', (await pub('public_consignment_document', { p_consignment_id: C, p_batch_id: bid })).batches.map((b) => b.number).join() === '2');
  check('batch kontrak lain ditolak', (await pub('public_consignment_document', { p_consignment_id: C2, p_batch_id: bid })) === null);
  d = await pub('public_consignment_document', { p_consignment_id: C, p_return_id: ret1 });
  check('berita retur', d.batches === null && d.return.items[0].quantity === 2 && d.return.voided);
  d = await pub('public_consignment_document', { p_consignment_id: C }, manager, 'authenticated');
  check('admin melihat alamat lengkap', d.reseller.address === 'Jl. Rahasia 9' && d.reseller.phone === '081211112222');
  await q(`update store_settings set qris_enabled=true, qris_max_amount=350000, qris_image_url='https://x/q.webp', bank_transfer_enabled=true, bank_account_number='123'`);
  r = await sell(settler, s2);
  d = await pub('public_consignment_receipt', { p_sale_id: r.rows[0].r });
  check('belum lunas: rekening dan QRIS tampil', d.bank?.number === '123' && d.qris !== null && d.remaining === 20000);
  await q('update store_settings set qris_max_amount=10000');
  check('QRIS mengikuti batas toko', (await pub('public_consignment_receipt', { p_sale_id: r.rows[0].r })).qris === null);
  check('tautan dokumen', consignmentLinkFrom(new URLSearchParams('csg=1'))?.kind === 'receipt' && consignmentLinkFrom(new URLSearchParams('csg_surat_jalan=1&batch=2'))?.batch === '2' && consignmentLinkFrom(new URLSearchParams('receipt=1')) === null);

  // --- pendaftaran reseller -----------------------------------------------------------------------
  const reg = (o = {}) => rpc(null, 'submit_reseller_registration', { p_name: 'Sari', p_phone: '0813-5555-6666', p_email: 'Sari@Mail.com', p_reseller_type: 'white_label', p_city: 'Solo', ...o }, 'anon');
  check('pendaftaran publik', (await reg()).ok);
  check('daftar ulang tidak ganda', (await reg({ p_name: 'Sari 2' })).ok && (await q('select count(*) n from reseller_registrations'))[0].n === 1);
  for (const [n, o] of [['telepon', { p_phone: '123' }], ['email', { p_email: 'x' }], ['jenis', { p_reseller_type: 'x' }], ['nama', { p_name: ' ' }]]) check(`pendaftaran ${n} salah ditolak`, !(await reg(o)).ok);
  const g1 = (await q('select id from reseller_registrations'))[0].id;
  r = await rpc(manager, 'decide_reseller_registration', { p_id: g1, p_approve: true });
  check('disetujui: jadi pelanggan reseller', r.ok && (await one('customers', r.rows[0].r)).is_reseller && (await one('customers', r.rows[0].r)).city === 'Solo', r.err);
  check('tidak bisa diputuskan dua kali', !(await rpc(manager, 'decide_reseller_registration', { p_id: g1, p_approve: false })).ok);
  await reg({ p_name: 'Budi', p_phone: '081233334444' });
  const g2 = (await q(`select id from reseller_registrations where status='new'`))[0].id;
  check('nomor milik pelanggan lama tidak digabung diam-diam', (await rpc(manager, 'decide_reseller_registration', { p_id: g2, p_approve: true })).err?.includes('sudah dipakai'));
  check('kandidat pelanggan', (await as(manager, 'select * from reseller_registration_matches($1)', [g2])).rows?.[0].customer_id === N);
  check('pelanggan bernomor lain ditolak', !(await rpc(manager, 'decide_reseller_registration', { p_id: g2, p_approve: true, p_customer_id: R })).ok);
  const total = (await q('select count(*) n from customers'))[0].n;
  r = await rpc(manager, 'decide_reseller_registration', { p_id: g2, p_approve: true, p_customer_id: N });
  check('dihubungkan ke pelanggan lama', r.ok && (await one('customers', N)).is_reseller && (await q('select count(*) n from customers'))[0].n === total, r.err);
  let last;
  for (let n = 0; n < 31; n++) last = await reg({ p_phone: `0814000${String(10000 + n)}` });
  check('pembatas spam', last.err?.includes('ramai'), last.err);
} catch (e) {
  failed++;
  console.log('ERROR', e.stack);
} finally {
  await pool.end();
  // Windows kadang masih mengunci folder data sesaat setelah Postgres berhenti; itu bukan kegagalan uji.
  await server.stop().catch((e) => { if (e.code !== 'EBUSY') throw e; });
}
console.log(failed ? `${failed} gagal, ${passed} lulus` : `Semua lulus (${passed})`);
process.exit(failed ? 1 : 0);
