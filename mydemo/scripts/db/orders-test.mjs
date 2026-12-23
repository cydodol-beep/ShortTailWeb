// Uji Fase 6 dan 7 (migrasi 0600, 0700) di Postgres sungguhan, termasuk checkout dan packing bersamaan.
// Butuh paket `embedded-postgres` dan `pg` (tidak dipasang di proyek; salin file ini ke folder
// yang punya keduanya). Pakai: node orders-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { randomUUID as uuid } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const ROOT = process.argv[2];
const load = (f) => import(pathToFileURL(join(ROOT, f)).href);
const { priceCart, parseTiers, percentOf, discountNeedsApproval } = await load('src/lib/pricing.ts');
const { STATUS_MOVES, ORDER_STATUSES } = await load('src/lib/orders.ts');
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);
pg.types.setTypeParser(1184, (v) => v); // tetap teks agar presisi mikrodetik tidak hilang

let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${name}  [${String(detail).slice(0, 300)}]`);
  }
};

const port = 55439;
const server = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), 'st-pg-')), 'data'),
  user: 'postgres',
  password: 'x',
  port,
  persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'],
  onLog() {},
  onError() {},
});
await server.initialise();
await server.start();
const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres', max: 20 });

try {
  const q = async (sql, p) => (await pool.query(sql, p)).rows;
  // Tiru default Supabase: tabel dan fungsi baru otomatis terbuka untuk anon/authenticated.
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

  const awal = (await q('select tax_rate t, discount_approval_percent d from store_settings'))[0];
  check('nilai awal PPN 11% dan batas 20%', awal.t === 11 && awal.d === 20, JSON.stringify(awal));
  // Uji Fase 6 dan 7 ditulis tanpa pajak dan batas; keduanya diuji tersendiri di bagian akhir.
  await q('update store_settings set tax_rate=0, discount_approval_percent=100');
  const mk = async (e) => (await q('insert into auth.users (email) values ($1) returning id', [e]))[0].id;
  const master = await mk('m');
  const staff = await mk('s');
  const customer = await mk('c');
  const role = (u, c) => q('insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $2 from admin_roles where code=$3', [u, master, c]);
  await role(master, 'master_admin');
  await role(staff, 'staff_admin');
  const grant = (c) =>
    q(`insert into admin_role_permissions (role_id, permission_id, granted_by)
       select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='staff_admin' and p.code=$2`, [master, c]);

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
    const cast = (x) => (x === 'p_items' ? '::jsonb' : x === 'p_discount_tiers' ? '::numeric[]' : '');
    return as(
      user,
      `select ${fn}(${k.map((x, i) => `${x} => $${i + 1}${cast(x)}`).join(', ')}) as r`,
      k.map((x) => (x === 'p_items' ? JSON.stringify(args[x]) : args[x])),
      dbRole,
    );
  };
  const save = (user, a) => rpc(user, 'pos_save_order', { p_idempotency_key: uuid(), p_payment_method: 'cash', ...a });
  const order = async (id) => (await q('select * from orders where id=$1', [id]))[0];
  const stock = async (p, v) =>
    (await q(`select stock_quantity s from ${v ? 'product_variants' : 'products'} where id=$1`, [v ?? p]))[0].s;
  const prod = async (n, price, st, hasVariants = false) =>
    (await q('insert into products (name, base_price, stock_quantity, unit_weight_grams, has_variants) values ($1,$2,$3,500,$4) returning id', [n, price, st, hasVariants]))[0].id;

  const A = await prod('Nametag', 50000, 100);
  const B = await prod('Kalung', 33333, 50);
  const V = await prod('Paspor', 40000, 17, true);
  const variant = async (n, adj, st) =>
    (await q('insert into product_variants (product_id, variant_name, price_adjustment, stock_quantity) values ($1,$2,$3,$4) returning id', [V, n, adj, st]))[0].id;
  const V1 = await variant('Biru', 5000, 10);
  const V2 = await variant('Merah', 0, 7);
  const cust = (await q(`insert into customers (name, phone) values ('Budi','081234567890') returning id`))[0].id;
  const SM = (await q(`insert into shipping_methods (name,courier_code,service_code) values ('JNE REG','jne','REG') returning id`))[0].id;
  await q(`insert into shipping_method_rates (shipping_method_id,province_code,province_name,service_code,base_fee,additional_fee_per_kg) values ($1,'31','DKI Jakarta','REG',10000,8000)`, [SM]);
  const it = (p, n, o = {}) => ({ product_id: p, variant_id: null, quantity: n, discount_type: 'none', discount_value: 0, ...o });
  const pct = (v) => ({ discount_type: 'percent', discount_value: v });
  const rp = (v) => ({ discount_type: 'amount', discount_value: v });
  const free = { discount_type: 'free' };

  // --- checkout dasar -------------------------------------------------------
  let r = await save(master, { p_items: [it(A, 2), it(V, 1, { variant_id: V1 })], p_expected_total: 145000, p_payment_mode: 'full', p_customer_id: cust });
  check('checkout lunas', r.ok, r.err);
  let o = await order(r.rows[0].r);
  check('status paid, sisa 0, sumber pos', o.status === 'paid' && o.remaining_balance === 0 && o.is_full_payment && o.source === 'pos', JSON.stringify(o));
  check('nomor pesanan', /^POS-\d{8}-0001$/.test(o.custom_order_id), o.custom_order_id);
  check('stok dipotong sekali', (await stock(A)) === 98 && (await stock(V, V1)) === 9 && (await stock(V)) === 16);
  const firstItem = (await q('select id from order_items where order_id=$1 and product_id=$2', [o.id, A]))[0].id;

  // --- penolakan dan rollback -------------------------------------------------
  const snap = async () =>
    JSON.stringify(await q('select (select count(*) from orders) o, (select count(*) from order_items) i, (select max(last_number) from order_number_counters) n'));
  const before = await snap();
  r = await save(master, { p_items: [it(A, 1)], p_expected_total: 1 });
  check('total palsu ditolak', r.err?.includes('total berubah'), r.err);
  r = await save(master, { p_items: [it(A, 1), it(B, 51)], p_expected_total: 1749983 });
  check('stok kurang ditolak', r.err?.includes('stok tidak cukup: Kalung'), r.err);
  r = await save(master, { p_items: [it(B, 30), it(B, 30)], p_expected_total: 1999980 });
  check('baris produk sama dijumlahkan saat cek stok', r.err?.includes('stok tidak cukup'), r.err);
  r = await save(master, { p_items: [it(A, 8)], p_expected_total: 400000, p_payment_method: 'qris' });
  check('QRIS di atas batas ditolak', r.err?.includes('QRIS'), r.err);
  const a1 = [it(A, 1)];
  for (const [n, a] of [
    ['kosong', { p_items: [] }],
    ['qty 0', { p_items: [it(A, 0)] }],
    ['qty negatif', { p_items: [it(A, -5)] }],
    ['qty pecahan', { p_items: [it(A, 1.5)] }],
    ['varian tidak dipilih', { p_items: [it(V, 1)] }],
    ['varian produk lain', { p_items: [it(A, 1, { variant_id: V1 })] }],
    ['diskon 101%', { p_items: [it(A, 1, pct(101))] }],
    ['diskon rupiah negatif', { p_items: [it(A, 1, rp(-5))] }],
    ['diskon rupiah > harga', { p_items: [it(A, 1, rp(60000))] }],
    ['tier negatif', { p_items: a1, p_discount_tiers: [-10] }],
    ['tier null', { p_items: a1, p_discount_tiers: [null] }],
    ['ongkir negatif', { p_items: a1, p_shipping_mode: 'manual', p_manual_shipping_fee: -1 }],
    ['metode bayar', { p_items: a1, p_payment_method: 'emas' }],
    ['mode bayar null', { p_items: a1, p_payment_mode: null }],
    ['COD nonaktif', { p_items: a1, p_payment_method: 'cod' }],
    ['DP = total', { p_items: a1, p_payment_mode: 'deposit', p_deposit_amount: 50000 }],
    ['DP tanpa nilai', { p_items: a1, p_payment_mode: 'deposit' }],
    ['tujuan tanpa tarif', { p_items: a1, p_shipping_mode: 'quote', p_shipping_method_id: SM, p_shipping_province_code: '99' }],
    ['order_item_id pesanan lain', { p_items: [it(A, 1, { order_item_id: firstItem })] }],
  ]) {
    r = await save(master, { p_expected_total: 50000, ...a });
    check('ditolak: ' + n, !r.ok, 'lolos');
  }
  check('gagal = tidak ada pesanan parsial, stok utuh', (await snap()) === before && (await stock(A)) === 98 && (await stock(B)) === 50);

  // --- diskon: TS dan SQL harus sama -------------------------------------------
  check(
    'parser tier',
    JSON.stringify(parseTiers('25% + 5%')) === '[25,5]' && parseTiers('').length === 0 &&
      ['25+', 'abc', '101', '-5', '0', '1+1+1+1+1+1'].every((x) => parseTiers(x) === null),
  );
  check('25+5 dari 100000 = 71250', priceCart([{ price: 100000, quantity: 1, discountType: 'none', discountValue: 0 }], [25, 5]).net === 71250);
  await q('update products set stock_quantity=1000000 where id in ($1,$2)', [A, B]);
  const types = ['none', 'percent', 'amount', 'free'];
  const rnd = (n) => Math.floor(Math.random() * n);
  let mismatch = '';
  for (let n = 0; n < 60 && !mismatch; n++) {
    const lines = Array.from({ length: 1 + rnd(4) }, () => {
      const b = rnd(2);
      const t = types[rnd(4)];
      return {
        pid: b ? B : A,
        price: b ? 33333 : 50000,
        quantity: 1 + rnd(9),
        discountType: t,
        discountValue: t === 'percent' ? (1 + rnd(10000)) / 100 : t === 'amount' ? 1 + rnd(30000) : 0,
      };
    });
    const tiers = Array.from({ length: rnd(4) }, () => (1 + rnd(9000)) / 100);
    const net = priceCart(lines, tiers).net;
    r = await save(master, {
      p_items: lines.map((l) => it(l.pid, l.quantity, { discount_type: l.discountType, discount_value: l.discountValue })),
      p_discount_tiers: tiers,
      p_expected_total: net,
    });
    if (!r.ok) mismatch = r.err + JSON.stringify({ lines, tiers });
    else if ((await order(r.rows[0].r)).total_amount !== net) mismatch = 'beda ' + JSON.stringify({ lines, tiers });
  }
  check('60 keranjang acak: total TS = total SQL', !mismatch, mismatch);
  r = await save(master, { p_items: [it(A, 1, free)], p_expected_total: 0 });
  check('pesanan gratis langsung lunas', r.ok && (await order(r.rows[0].r)).status === 'paid', r.err);

  // --- DP dan pelunasan ---------------------------------------------------------
  const pay = (id, amount, method = 'cash', key = uuid()) =>
    rpc(master, 'record_order_payment', { p_idempotency_key: key, p_order_id: id, p_amount: amount, p_payment_method: method });
  const move = (id, s) => rpc(master, 'set_order_status', { p_order_id: id, p_status: s });
  r = await save(master, { p_items: [it(A, 2)], p_expected_total: 100000, p_payment_mode: 'deposit', p_deposit_percentage: 30 });
  let id = r.rows?.[0].r;
  o = await order(id);
  check('DP 30%', o?.deposit_amount === 30000 && o.remaining_balance === 70000 && o.status === 'pending' && o.is_deposit, r.err ?? JSON.stringify(o));
  check('status paid ditolak saat ada sisa', !(await move(id, 'paid')).ok);
  check('bayar melebihi sisa ditolak', !(await pay(id, 70001)).ok);
  const k = uuid();
  await pay(id, 20000, 'cash', k);
  await pay(id, 20000, 'cash', k);
  check('pembayaran ganda dicatat sekali', (await order(id)).remaining_balance === 50000);
  await pay(id, 50000, 'bank_transfer');
  o = await order(id);
  check('pelunasan', o.status === 'paid' && o.remaining_balance === 0 && o.is_full_payment);

  // --- ongkir ---------------------------------------------------------------------
  const ship = { p_shipping_method_id: SM, p_shipping_province_code: '31' };
  r = await save(master, { p_items: [it(A, 5)], p_expected_total: 276000, p_shipping_mode: 'quote', ...ship });
  check('ongkir 2,5 kg = 10000 + 2x8000', r.ok && (await order(r.rows[0].r)).shipping_fee === 26000, r.err);
  r = await save(master, { p_items: [it(A, 5)], p_expected_total: 255000, p_shipping_mode: 'manual', p_manual_shipping_fee: 5000, ...ship });
  o = r.ok ? await order(r.rows[0].r) : {};
  check('ongkir manual menyimpan tarif sistem', o.shipping_fee === 5000 && o.shipping_quoted_fee === 26000, r.err);
  check('ongkir manual diaudit', (await q(`select 1 from admin_audit_logs where entity_id=$1 and action='order.shipping_overridden'`, [o.id])).length === 1);
  await q('update store_settings set enable_cod=true, cod_fee=3000');
  r = await save(master, { p_items: a1, p_expected_total: 53000, p_payment_method: 'cod' });
  check('COD + biaya, status pending', r.ok && (await order(r.rows[0].r)).status === 'pending', r.err);

  // --- edit -------------------------------------------------------------------------
  await q('update products set stock_quantity=100 where id in ($1,$2)', [A, B]);
  r = await save(master, { p_items: [it(A, 5), it(B, 1), it(V, 2, { variant_id: V1 })], p_expected_total: 250000 + 33333 + 90000 });
  id = r.rows[0].r;
  o = await order(id);
  const sv = await stock(V, V1);
  const old = await q('select * from order_items where order_id=$1 order by line_no', [id]);
  await q('update products set base_price=60000 where id=$1', [A]);
  const edit = {
    p_order_id: id,
    p_expected_updated_at: o.updated_at,
    p_items: [it(A, 7, { order_item_id: old[0].id }), it(V, 1, { variant_id: V1, order_item_id: old[2].id }), it(V, 1, { variant_id: V2 })],
    p_expected_total: 350000 + 45000 + 40000,
  };
  r = await save(master, edit);
  check('edit berhasil, harga lama dipakai', r.ok && (await order(id)).total_amount === 435000, r.err);
  check('edit: hanya selisih stok', (await stock(A)) === 93 && (await stock(B)) === 100 && (await stock(V, V1)) === sv + 1);
  check('edit: stok induk = jumlah varian', (await stock(V)) === (await stock(V, V1)) + (await stock(V, V2)));
  check('edit: item lama terganti', (await q('select 1 from order_items where order_id=$1', [id])).length === 3);
  r = await save(master, edit);
  check('edit dengan versi lama ditolak', r.err?.includes('pengguna lain'), r.err);
  o = await order(id);
  r = await save(master, { p_order_id: id, p_expected_updated_at: o.updated_at, p_items: [it(A, 500)], p_expected_total: 30000000 });
  check('edit gagal: pesanan dan stok utuh', !r.ok && (await order(id)).total_amount === 435000 && (await stock(A)) === 93, r.err);

  r = await save(master, { p_items: [it(B, 3)], p_expected_total: 99999, p_payment_mode: 'full' });
  id = r.rows[0].r;
  o = await order(id);
  const down = { p_order_id: id, p_expected_updated_at: o.updated_at, p_items: [it(B, 1)], p_expected_total: 33333 };
  r = await save(master, down);
  check('kelebihan bayar harus eksplisit', r.err?.includes('66666'), r.err);
  r = await save(master, { ...down, p_refund_excess: true });
  o = await order(id);
  check('kelebihan bayar dikembalikan', r.ok && o.paid_amount === 33333 && o.status === 'paid', r.err);
  r = await save(master, { p_order_id: id, p_expected_updated_at: o.updated_at, p_items: [it(B, 2)], p_expected_total: 66666 });
  o = await order(id);
  check('pesanan lunas menjadi lebih mahal -> pending dengan sisa', r.ok && o.status === 'pending' && o.remaining_balance === 33333, r.err);

  // --- status, batal, retur, hapus ------------------------------------------------------
  const moves = [];
  for (const f of ORDER_STATUSES)
    for (const t of ORDER_STATUSES)
      if ((await q('select order_status_can_move($1,$2) r', [f, t]))[0].r !== (STATUS_MOVES[f] ?? []).includes(t)) moves.push(`${f}>${t}`);
  check('peta status TS = SQL', moves.length === 0, moves);
  const close = (oid, s, restore, refund, u = master) =>
    rpc(u, 'close_order', { p_order_id: oid, p_status: s, p_restore_stock: restore, p_refund: refund, p_reason: 'uji coba' });
  const del = (oid, restore, u = master) => rpc(u, 'delete_order', { p_order_id: oid, p_restore_stock: restore, p_reason: 'uji coba' });
  const sb = await stock(B);
  r = await close(id, 'cancelled', true, true);
  o = await order(id);
  check('batal: stok kembali, uang nol', r.ok && (await stock(B)) === sb + 2 && o.paid_amount === 0 && o.status === 'cancelled', r.err ?? JSON.stringify(o));
  check('batal dua kali ditolak', !(await close(id, 'cancelled', true, false)).ok);
  check('status dari cancelled ditolak', !(await move(id, 'paid')).ok);
  check('bayar pesanan batal ditolak', !(await pay(id, 1)).ok);
  check('hapus setelah stok kembali', (await del(id, true)).ok);
  check('stok tidak kembali dua kali', (await stock(B)) === sb + 2);
  check('jejak hapus ada di audit', (await q(`select 1 from admin_audit_logs where entity_id=$1 and action='order.deleted'`, [id])).length === 1);
  r = await save(master, { p_items: [it(B, 4)], p_expected_total: 133332 });
  id = r.rows[0].r;
  await del(id, false);
  check('hapus tanpa stok', (await stock(B)) === sb - 2 && !(await order(id)));
  r = await save(master, { p_items: [it(B, 1)], p_expected_total: 33333, p_payment_mode: 'full' });
  id = r.rows[0].r;
  check('retur sebelum dikirim ditolak', !(await close(id, 'Retur', true, true)).ok);
  for (const s of ['packed', 'shipped', 'completed']) check('ke ' + s, (await move(id, s)).ok);
  check('batal setelah selesai ditolak', !(await close(id, 'cancelled', true, false)).ok);
  r = await save(master, { p_order_id: id, p_expected_updated_at: (await order(id)).updated_at, p_items: [it(B, 1)], p_expected_total: 33333 });
  check('edit setelah selesai ditolak', !r.ok);
  check('retur', (await close(id, 'Retur', true, true)).ok && (await stock(B)) === sb - 2);
  check('riwayat status lengkap', (await q('select 1 from order_status_history where order_id=$1', [id])).length === 6);
  check('produk yang pernah dipesan tidak bisa dihapus', !(await rpc(master, 'delete_product_safe', { p_product_id: A })).ok);

  // --- stok langsung ------------------------------------------------------------------------
  r = await rpc(master, 'set_stock', { p_product_id: V, p_variant_id: V2, p_quantity: 20, p_reason: 'Koreksi' });
  check('set stok varian', r.ok && (await stock(V, V2)) === 20 && (await stock(V)) === 20 + (await stock(V, V1)), r.err);

  // --- izin -----------------------------------------------------------------------------------
  const one = { p_items: a1, p_expected_total: 60000 };
  for (const [n, u, dbRole] of [['staf tanpa izin', staff], ['customer', customer], ['anon', null, 'anon']]) {
    r = await rpc(u, 'pos_save_order', { p_idempotency_key: uuid(), p_payment_method: 'cash', ...one }, dbRole);
    check('checkout ditolak: ' + n, r.code === '42501', r.err);
  }
  await grant('pos.checkout');
  r = await save(staff, one);
  check('staf dengan pos.checkout bisa', r.ok, r.err);
  const so = r.rows[0].r;
  check('diskon butuh izin', (await save(staff, { ...one, p_discount_tiers: [10], p_expected_total: 54000 })).err?.includes('pos.apply_discount'));
  check('gratis butuh izin', (await save(staff, { p_items: [it(A, 1, free)], p_expected_total: 0 })).err?.includes('pos.apply_discount'));
  r = await save(staff, { ...one, p_order_id: so, p_expected_updated_at: (await order(so)).updated_at });
  check('edit butuh orders.update_status', r.err?.includes('orders.update_status'), r.err);
  check('batal butuh orders.cancel', (await close(so, 'cancelled', true, false, staff)).err?.includes('orders.cancel'));
  check('tanpa orders.view melihat 0 baris', (await as(staff, 'select * from orders')).rows?.length === 0);
  await grant('orders.view');
  check('orders.view melihat baris', (await as(staff, 'select * from orders')).rows?.length > 0);
  await grant('orders.cancel');
  r = await save(master, { ...one, p_payment_mode: 'full' });
  check('hapus butuh orders.delete, bukan orders.cancel', (await del(r.rows[0].r, true, staff)).err?.includes('orders.delete'));
  await grant('orders.delete');
  check('hapus pesanan berbayar butuh orders.refund', (await del(r.rows[0].r, true, staff)).err?.includes('orders.refund'));
  for (const t of ['orders', 'order_items', 'order_payments', 'order_promotions', 'order_status_history', 'order_number_counters']) {
    check(`anon tidak bisa baca ${t}`, !(await as(null, `select * from ${t}`, [], 'anon')).ok);
    check(`customer melihat 0 baris ${t}`, !((await as(customer, `select * from ${t}`)).rows?.length > 0));
    check(`master tidak bisa hapus langsung ${t}`, !(await as(master, `delete from ${t}`)).ok);
  }
  check('update langsung orders ditolak', !(await as(master, 'update orders set total_amount=0')).ok);
  for (const f of [`order_apply_stock('${A}',null,99)`, `order_restore_stock('${so}')`, `order_refresh_payment('${so}')`, `next_order_number('pos')`])
    check('fungsi internal tertutup: ' + f.split('(')[0], (await as(master, `select ${f}`)).code === '42501');
  check('hitungan status', (await as(master, 'select * from order_status_counts()')).rows.length > 3);
  check('tujuan pengiriman', (await as(master, 'select * from shipping_destinations($1)', [SM])).rows?.length === 1);
  check('0 kolom JSON', (await q(`select 1 from information_schema.columns where table_schema='public' and data_type in ('json','jsonb')`)).length === 0);

  // --- bersamaan (koneksi terpisah) -------------------------------------------------------------
  const many = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
  const errs = (rs) => rs.map((x) => x.err).join('|');
  await q('update products set stock_quantity=5 where id=$1', [A]);
  let rs = await many(12, () => save(master, one));
  check('12 kasir rebutan 5 stok: tepat 5 berhasil', rs.filter((x) => x.ok).length === 5 && (await stock(A)) === 0, errs(rs));
  check('sisanya gagal karena stok', rs.filter((x) => !x.ok).every((x) => x.err.includes('stok tidak cukup')), errs(rs));
  await q('update products set stock_quantity=50 where id in ($1,$2)', [A, B]);
  const key = uuid();
  rs = await many(6, () => save(master, { ...one, p_idempotency_key: key }));
  check('klik ganda: satu pesanan, stok sekali', rs.every((x) => x.ok) && new Set(rs.map((x) => x.rows[0].r)).size === 1 && (await stock(A)) === 49, errs(rs));
  rs = await many(16, (i) => save(master, { p_items: i % 2 ? [it(A, 1), it(B, 1)] : [it(B, 1), it(A, 1)], p_expected_total: 93333 }));
  check('urutan produk terbalik: tidak ada deadlock', rs.every((x) => x.ok) && (await stock(A)) === 33 && (await stock(B)) === 34, errs(rs));
  id = rs[0].rows[0].r;
  const ver = (await order(id)).updated_at;
  rs = await many(2, (i) => save(master, { p_order_id: id, p_expected_updated_at: ver, p_items: [it(A, i + 2)], p_expected_total: 60000 * (i + 2) }));
  check('dua edit bersamaan: satu menang', rs.filter((x) => x.ok).length === 1, errs(rs));
  const bs = await stock(A);
  const qn = (await q('select quantity from order_items where order_id=$1', [id]))[0].quantity;
  rs = await many(3, () => close(id, 'cancelled', true, false));
  check('tiga batal bersamaan: stok kembali sekali', rs.filter((x) => x.ok).length === 1 && (await stock(A)) === bs + qn, errs(rs));
  check('nomor pesanan unik', (await q('select count(*) - count(distinct custom_order_id) d from orders'))[0].d === 0);

  // --- Fase 7: batch packing ----------------------------------------------------
  await q('update products set stock_quantity=1000 where id in ($1,$2)', [A, B]);
  const mkOrder = async (a) => {
    const x = await save(master, a);
    if (!x.ok) throw new Error(x.err);
    const oid = x.rows[0].r;
    return { id: oid, items: await q('select id, quantity from order_items where order_id=$1 order by line_no', [oid]) };
  };
  const pack = (user, p, qty, extra = {}, dbRole) =>
    rpc(user, 'save_packing_batch', {
      p_idempotency_key: uuid(), p_order_id: p.id, p_packed_by: 'Rina',
      p_items: qty.map((n, i) => ({ order_item_id: p.items[i].id, quantity: n })).filter((x) => x.quantity !== 0), ...extra,
    }, dbRole);
  const st = async (p) => (await order(p.id)).status;
  const left = async (p) =>
    (await q(`select i.quantity - coalesce((select sum(quantity_packed) from packing_batch_items b where b.order_item_id=i.id),0) s from order_items i where order_id=$1 order by line_no`, [p.id])).map((x) => x.s).join();
  const mixed = { p_items: [it(A, 5), it(B, 3)], p_expected_total: 399999, p_payment_mode: 'full' };
  const P = await mkOrder(mixed);
  const stokA = await stock(A);

  r = await pack(master, P, [2, 0]);
  const b1 = r.rows?.[0].r;
  check('batch 1 sebagian', r.ok && (await st(P)) === 'Partial/Batch packed' && (await left(P)) === '3,3', r.err);
  r = await pack(master, P, [4, 0]);
  check('batch melebihi sisa ditolak', r.err?.includes('melebihi sisa') && r.err.includes('sisa 3') && (await left(P)) === '3,3', r.err);
  r = await rpc(master, 'set_order_status', { p_order_id: P.id, p_status: 'packed' });
  check('sebagian tidak bisa ditandai packed manual', !r.ok);
  r = await save(master, { ...mixed, p_payment_mode: 'unpaid', p_order_id: P.id, p_expected_updated_at: (await order(P.id)).updated_at });
  check('pesanan yang sedang dikemas tidak bisa diubah', !r.ok);
  r = await pack(master, P, [3, 3], { p_notes: 'sisa' });
  const b2 = r.rows?.[0].r;
  check('batch 2 menghabiskan sisa -> packed', r.ok && (await st(P)) === 'packed' && (await left(P)) === '0,0', r.err);
  check('kode batch', (await q('select batch_code c from packing_batches where id=$1', [b2]))[0].c === (await order(P.id)).custom_order_id + '-B2');
  r = await pack(master, P, [1, 0]);
  check('packed: batch baru ditolak', !r.ok);
  r = await pack(master, P, [6, 0], { p_batch_id: b1 });
  check('ubah batch melebihi sisa ditolak', !r.ok && (await left(P)) === '0,0', r.err);
  r = await pack(master, P, [1, 0], { p_batch_id: b1 });
  check('ubah batch lebih kecil -> sebagian lagi', r.ok && (await st(P)) === 'Partial/Batch packed' && (await left(P)) === '1,0', r.err);
  r = await rpc(master, 'delete_packing_batch', { p_batch_id: b2 });
  check('hapus batch mengembalikan sisa', r.ok && (await left(P)) === '4,3' && (await st(P)) === 'Partial/Batch packed', r.err);
  r = await rpc(master, 'delete_packing_batch', { p_batch_id: b1 });
  check('hapus batch terakhir -> kembali paid', r.ok && (await left(P)) === '5,3' && (await st(P)) === 'paid', r.err);
  check('packing tidak mengubah stok', (await stock(A)) === stokA);
  for (const [n, qty, x] of [
    ['qty negatif', [-1, 0], {}],
    ['tanpa barang', [0, 0], {}],
    ['tanpa pengemas', [1, 0], { p_packed_by: ' ' }],
    ['barang ganda', [], { p_items: [1, 1].map((quantity) => ({ order_item_id: P.items[0].id, quantity })) }],
    ['qty pecahan', [], { p_items: [{ order_item_id: P.items[0].id, quantity: 1.5 }] }],
    ['barang pesanan lain', [], { p_items: [{ order_item_id: firstItem, quantity: 1 }] }],
    ['batch pesanan lain', [1, 0], { p_batch_id: uuid() }],
  ]) check('packing ditolak: ' + n, !(await pack(master, P, qty, x)).ok, 'lolos');

  const D = await mkOrder({ ...mixed, p_payment_mode: 'deposit', p_deposit_amount: 100000 });
  const U = await mkOrder({ ...mixed, p_payment_mode: 'unpaid' });
  for (const [p, want] of [[D, 'pending'], [U, 'quot/unpaid']]) {
    const b = (await pack(master, p, [5, 3])).rows[0].r;
    await rpc(master, 'delete_packing_batch', { p_batch_id: b });
    check('hapus batch -> ' + want, (await st(p)) === want, await st(p));
  }
  const bd = (await pack(master, D, [5, 3])).rows[0].r;
  await rpc(master, 'record_order_payment', { p_idempotency_key: uuid(), p_order_id: D.id, p_amount: 299999, p_payment_method: 'cash' });
  check('pelunasan saat packed tidak mengubah status packing', (await st(D)) === 'packed');
  await rpc(master, 'set_order_status', { p_order_id: D.id, p_status: 'shipped' });
  check('terkirim: batch terkunci', !(await pack(master, D, [1, 0], { p_batch_id: bd })).ok && !(await rpc(master, 'delete_packing_batch', { p_batch_id: bd })).ok);
  r = await rpc(master, 'delete_order', { p_order_id: D.id, p_restore_stock: true, p_reason: 'uji' });
  check('hapus pesanan ikut menghapus batch', r.ok && (await q('select 1 from packing_batches where order_id=$1', [D.id])).length === 0, r.err);

  rs = await many(8, () => pack(master, P, [2, 0]));
  check('8 petugas berebut 5 barang: 2 batch', rs.filter((x) => x.ok).length === 2 && (await left(P)) === '1,3', errs(rs));
  const pk = uuid();
  rs = await many(5, () => pack(master, P, [1, 0], { p_idempotency_key: pk }));
  check('klik ganda packing: satu batch', rs.every((x) => x.ok) && new Set(rs.map((x) => x.rows[0].r)).size === 1 && (await left(P)) === '0,3', errs(rs));
  check('izin packing: customer dan anon ditolak', !(await pack(customer, P, [0, 1])).ok && !(await pack(null, P, [0, 1], {}, 'anon')).ok);
  check('packing tidak terbaca customer/anon',
    (await as(customer, 'select * from packing_batches')).rows?.length === 0 && !(await as(null, 'select * from packing_batches', [], 'anon')).ok);
  check('tidak ada tulis langsung', !(await as(master, 'delete from packing_batches')).ok && !(await as(master, 'update packing_batch_items set quantity_packed=1')).ok);

  // --- Fase 7: struk publik ------------------------------------------------------
  await q(`update store_settings set bank_name='BCA', bank_account_number='123', bank_transfer_enabled=true, qris_enabled=true, qris_max_amount=350000, qris_image_url='https://x/q.webp', free_shipping_enabled=false`);
  await q(`update customers set address='Jl. Rahasia 9' where id=$1`, [cust]);
  const S = await mkOrder({
    p_items: [it(A, 2, pct(10)), it(B, 1, free)], p_discount_tiers: [25, 5], p_expected_total: 76950, p_payment_mode: 'deposit', p_deposit_amount: 20000,
    p_customer_id: cust, p_recipient_name: 'Nama Lama', p_recipient_phone: '089999999999', p_recipient_address: 'Jl. Rahasia 9', p_recipient_city: 'Jakarta', p_notes: 'CATATAN INTERNAL',
  });
  const rec = async (rid, user = null, role2 = 'anon') => (await rpc(user, 'public_receipt', { p_order_id: rid }, role2)).rows?.[0].r;
  let s = await rec(S.id);
  check('struk publik terbaca anon', s?.total === 76950 && s.remaining === 56950 && s.items.length === 2 && s.global_discount === 31050 && s.tiers.join() === '25,5', JSON.stringify(s));
  check('struk memakai nama pelanggan terbaru', s.customer.name === 'Budi');
  const raw = JSON.stringify(s);
  check('struk tanpa data pribadi/internal', !/Rahasia|rahasia|CATATAN|81234567|89999|customer_id/.test(raw) && s.customer.phone_masked === '0812****7890', raw);
  check('kunci struk persis daftar putih', Object.keys(s).sort().join() === 'bank,cod_fee,created_at,customer,global_discount,is_deposit,item_discount,items,number,paid,payment_method,qris,remaining,shipping_fee,shipping_mode,shipping_name,status,store,subtotal,tax_amount,tax_rate,tiers,total', Object.keys(s).sort().join());
  check('QRIS dan rekening tampil saat memenuhi syarat', s.qris?.image_url && s.bank?.number === '123');
  await q('update store_settings set qris_max_amount=76949');
  s = await rec(S.id);
  check('QRIS hilang di atas batas, rekening tetap', s.qris === null && s.bank !== null);
  await q('update store_settings set qris_max_amount=76950');
  check('QRIS tampil tepat di batas', (await rec(S.id)).qris !== null);
  await q('update store_settings set qris_enabled=false');
  check('QRIS hilang saat nonaktif', (await rec(S.id)).qris === null);
  await rpc(master, 'close_order', { p_order_id: S.id, p_status: 'cancelled', p_restore_stock: true, p_refund: false, p_reason: 'ALASAN RAHASIA' });
  s = await rec(S.id);
  check('pesanan batal: tanpa cara bayar dan tanpa alasan', s.bank === null && s.qris === null && !JSON.stringify(s).includes('ALASAN'));
  check('struk tidak ada -> null', (await rec(uuid())) === null);
  check('anon tetap tidak bisa membaca orders', !(await as(null, 'select * from orders', [], 'anon')).ok);

  // --- PPN -------------------------------------------------------------------------
  const lama = await mkOrder({ p_items: [it(A, 1)], p_expected_total: 60000 });
  await q('update store_settings set tax_rate=11, enable_cod=true, cod_fee=3000');
  r = await save(master, { p_items: [it(A, 1)], p_expected_total: 60000 });
  check('total tanpa PPN ditolak', r.err?.includes('total berubah menjadi Rp 66600'), r.err);
  r = await save(master, { p_items: [it(A, 2, pct(10))], p_discount_tiers: [25], p_expected_total: 81000 + 8910 + 7000 + 3000, p_payment_method: 'cod', p_shipping_mode: 'manual', p_manual_shipping_fee: 7000 });
  check('PPN dari barang setelah diskon, tanpa ongkir dan COD', r.ok, r.err);
  o = await order(r.rows[0].r);
  check('PPN tersimpan', o.tax_rate === 11 && o.tax_amount === 8910 && o.total_amount === 99910, JSON.stringify(o));
  s = await rec(o.id);
  check('PPN ada di struk', s.tax_rate === 11 && s.tax_amount === 8910);
  let beda = 0;
  for (let i = 0; i < 40; i++) {
    const n = 1 + Math.floor(Math.random() * 4);
    const t = Math.random() < 0.5 ? [7.5] : [];
    const rate = [11, 12, 1.1][i % 3];
    await q('update store_settings set tax_rate=$1', [rate]);
    const net = priceCart([{ price: 33333, quantity: n, discountType: 'none', discountValue: 0 }], t).net;
    r = await save(master, { p_items: [it(B, n)], p_discount_tiers: t, p_expected_total: net + percentOf(net, rate) });
    if (!r.ok || (await order(r.rows[0].r)).total_amount !== net + percentOf(net, rate)) beda++;
  }
  check('40 total PPN acak: TS = SQL persis', beda === 0, beda);
  await q('update store_settings set tax_rate=11');
  r = await save(master, { p_items: [it(A, 2)], p_expected_total: 120000, p_order_id: lama.id, p_expected_updated_at: (await order(lama.id)).updated_at });
  check('pesanan lama diubah tetap tanpa PPN', r.ok && (await order(lama.id)).tax_amount === 0, r.err);

  // --- Persetujuan diskon -------------------------------------------------------------
  await q('update store_settings set tax_rate=0, discount_approval_percent=20');
  const kasir = await mk('kasir');
  const spv = await mk('spv');
  await role(kasir, 'staff_admin');
  await role(spv, 'supervisor_admin');
  for (const c of ['pos.checkout', 'pos.apply_discount', 'orders.update_status', 'orders.view'])
    await q(`insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='staff_admin' and p.code=$2 on conflict do nothing`, [master, c]);
  await q(`insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='supervisor_admin' and p.code='orders.approve_discount' on conflict do nothing`, [master]);
  const ask = async (u, sub, disc) => rpc(u, 'request_discount_approval', { p_subtotal: sub, p_discount_amount: disc, p_cart_summary: '1x A', p_reason: 'pelanggan lama' });
  const decide = (u, aid, yes) => rpc(u, 'decide_discount_approval', { p_id: aid, p_approve: yes });
  const cart = (tier, x = {}) => ({ p_items: [it(A, 1)], p_discount_tiers: [tier], p_expected_total: 60000 - (60000 * tier) / 100, ...x });
  check('TS: tepat di batas tidak perlu', !discountNeedsApproval(60000, 12000, 20) && discountNeedsApproval(60000, 12001, 20));
  check('kasir: tepat 20% boleh', (await save(kasir, cart(20))).ok);
  r = await save(kasir, cart(30));
  check('kasir: 30% ditolak', r.err?.includes('melebihi batas 20.00 persen') && r.err.includes('supervisor'), r.err);
  check('kasir: item gratis ditolak', !(await save(kasir, { p_items: [it(A, 1, free)], p_expected_total: 0 })).ok);
  check('master tidak perlu persetujuan', (await save(master, cart(30))).ok);
  r = await ask(kasir, 60000, 18000);
  const ap = r.rows?.[0].r;
  check('kasir meminta persetujuan', r.ok, r.err);
  check('belum diputuskan: ditolak', !(await save(kasir, cart(30, { p_discount_approval_id: ap }))).ok);
  check('kasir tidak bisa menyetujui sendiri', !(await decide(kasir, ap, true)).ok);
  check('supervisor melihat permintaan', (await as(spv, `select * from discount_approvals where status='pending'`)).rows.length === 1);
  check('orang lain tidak melihat', (await as(customer, 'select * from discount_approvals')).rows.length === 0 && !(await as(null, 'select * from discount_approvals', [], 'anon')).ok);
  check('tidak bisa ditulis langsung', !(await as(kasir, `update discount_approvals set status='approved'`)).ok);
  r = await decide(spv, ap, true);
  check('supervisor menyetujui', r.ok, r.err);
  check('tidak bisa diputuskan dua kali', !(await decide(spv, ap, false)).ok);
  check('diskon lebih besar dari yang disetujui ditolak', !(await save(kasir, cart(40, { p_discount_approval_id: ap }))).ok);
  check('keranjang lain ditolak', !(await save(kasir, { p_items: [it(A, 2)], p_discount_tiers: [30], p_expected_total: 84000, p_discount_approval_id: ap })).ok);
  check('gagal tidak menghanguskan persetujuan', (await q('select used_at u from discount_approvals where id=$1', [ap]))[0].u === null);
  rs = await many(4, () => save(kasir, cart(30, { p_discount_approval_id: ap })));
  check('persetujuan hanya sekali pakai', rs.filter((x) => x.ok).length === 1, errs(rs));
  const dis = rs.find((x) => x.ok).rows[0].r;
  const ubah = async (x) => save(kasir, { p_order_id: dis, p_expected_updated_at: (await order(dis)).updated_at, ...x });
  check('edit menaikkan diskon ditolak', !(await ubah(cart(35))).ok);
  check('edit barang lebih mahal dengan persen sama ditolak', !(await ubah({ p_items: [it(A, 5)], p_discount_tiers: [30], p_expected_total: 210000 })).ok);
  r = await ubah(cart(30, { p_notes: 'x' }));
  check('edit tanpa menambah diskon boleh', r.ok, r.err);
  const no = (await ask(kasir, 60000, 18000)).rows[0].r;
  await decide(spv, no, false);
  check('yang ditolak tidak bisa dipakai', !(await save(kasir, cart(30, { p_discount_approval_id: no }))).ok);
  const p1 = (await ask(kasir, 60000, 18000)).rows[0].r;
  await ask(kasir, 60000, 18000);
  check('permintaan baru menggantikan yang lama', !(await decide(spv, p1, true)).ok);
  check('pajak dan persetujuan: diskon 101% ditolak', !(await ask(kasir, 100, 101)).ok && !(await ask(kasir, 100, 0)).ok);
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
