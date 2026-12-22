// Uji Fase 9.2 (migrasi 1100): profil, klaim dan gabung keranjang, checkout web, izin.
// Cara pakai sama dengan orders-test.mjs: node web-checkout-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { createHash, randomBytes, randomUUID as uuid } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = process.argv[2];
pg.types.setTypeParser(1700, Number);
pg.types.setTypeParser(20, Number);
let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${name}  [${String(detail).slice(0, 300)}]`);
  }
};
const port = 55436;
const server = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), 'st-pg-')), 'data'),
  user: 'postgres', password: 'x', port, persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {},
});
await server.initialise();
await server.start();
const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres', max: 25 });

try {
  const q = async (sql, p) => (await pool.query(sql, p)).rows;
  await pool.query(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const dir = join(ROOT, 'supabase/migrations');
  const files = readdirSync(dir).filter((f) => f.endsWith('.sql') && !f.includes('media_buckets')).sort();
  for (let i = 0; i < 2; i++) for (const f of files) await pool.query(readFileSync(join(dir, f), 'utf8'));

  async function as(role, user, sql, params = []) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
      await c.query(`set local role ${role}`);
      const rows = (await c.query(sql, params)).rows;
      await c.query('commit');
      return { ok: true, rows, r: rows[0]?.r };
    } catch (e) {
      await c.query('rollback');
      return { ok: false, err: e.message, code: e.code };
    } finally {
      c.release();
    }
  }
  const call = (role, user, fn, args) => {
    const k = Object.keys(args);
    return as(role, user, `select ${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, Object.values(args));
  };
  const me = (user, fn, args = {}) => call('authenticated', user, fn, args);
  const H = () => createHash('sha256').update(randomBytes(32)).digest('hex');
  const guest = async (lines, notes) => {
    const t = H();
    for (const [p, v, n] of lines) await call('service_role', null, 'guest_cart_add', { p_token_hash: t, p_new_token_hash: t, p_product_id: p, p_variant_id: v, p_quantity: n });
    if (notes) await call('service_role', null, 'guest_cart_notes', { p_token_hash: t, p_notes: notes });
    return t;
  };
  const claim = (t, u) => call('service_role', null, 'guest_cart_claim', { p_token_hash: t, p_auth_user_id: u });
  const prod = async (n, price, st, hv = false, w = 500) =>
    (await q('insert into products (name, sku, base_price, stock_quantity, has_variants, unit_weight_grams) values ($1,$1,$2,$3,$4,$5) returning id', [n, price, st, hv, w]))[0].id;
  const stock = async (p, v) => (await q(`select stock_quantity s from ${v ? 'product_variants' : 'products'} where id=$1`, [v ?? p]))[0].s;
  const A = await prod('Nametag', 50000, 10);
  const B = await prod('Kalung', 33333, 5);
  const V = await prod('Paspor', 40000, 7, true);
  const V1 = (await q(`insert into product_variants (product_id, variant_name, price_adjustment, stock_quantity) values ($1,'Biru',5000,7) returning id`, [V]))[0].id;
  const [M] = await q(`insert into shipping_methods (name,courier_code,service_code) values ('JNE REG','jne','REG') returning id`);
  await q(`insert into shipping_method_rates (shipping_method_id,province_code,province_name,city_code,city_name,service_code,base_fee,additional_fee_per_kg) values
    ($1,'31','DKI Jakarta',null,null,'REG',10000,8000), ($1,'32','Jawa Barat','3273','Kota Bandung','REG',15000,9000)`, [M.id]);
  await q(`update store_settings set tax_rate=11, bank_account_number='123', bank_name='BCA', qris_image_url='x', qris_enabled=true, qris_max_amount=350000, enable_cod=true, cod_fee=3000`);
  const user = async (e) => (await q('insert into auth.users (email) values ($1) returning id', [e]))[0].id;
  const [U, U2, U3] = [await user('a@x'), await user('b@x'), await user('c@x')];
  const P = { p_name: 'Rina Wati', p_phone: '0812-3456-7890', p_address: 'Jl. Melati No. 5 RT 01', p_province: 'DKI Jakarta', p_city: 'Jakarta Selatan', p_postcode: '12345' };
  const cartOf = async (u) => (await me(u, 'my_cart_get')).r;
  const ship = { p_shipping_mode: 'quote', p_shipping_method_id: M.id, p_province_code: '31', p_city_code: null };
  const buy = (u, total, o = {}) => me(u, 'web_checkout', { p_idempotency_key: uuid(), p_expected_total: total, p_payment_method: 'bank_transfer', ...ship, ...o });

  // --- klaim ------------------------------------------------------------------------
  let T = await guest([[A, null, 2], [V, V1, 1]], 'Bungkus kado');
  check('klaim butuh akun nyata', !(await claim(T, uuid())).ok);
  let r = await claim(T, U);
  check('klaim berhasil', r.ok && r.r.claimed === true && r.r.merged === false, JSON.stringify(r));
  let c = await cartOf(U);
  check('isi dan catatan utuh', c.items.length === 2 && c.total_quantity === 3 && c.notes === 'Bungkus kado', JSON.stringify(c));
  check('status tamu profil belum lengkap', (await q('select conversion_status s, converted_auth_user_id u from store_visitors where visitor_token_hash=$1', [T]))[0].s === 'authenticated_profile_incomplete');
  check('token tamu mati setelah klaim', (await call('service_role', null, 'guest_cart_get', { p_token_hash: T })).code === 'CT404');
  check('klaim ulang tidak menggandakan', (await claim(T, U)).r.claimed === false && (await cartOf(U)).total_quantity === 3);
  check('orang lain tidak bisa mengklaim token bekas', (await claim(T, U2)).r.claimed === false && (await cartOf(U2)).items.length === 0);

  // --- profil --------------------------------------------------------------------------
  check('checkout tanpa profil ditolak', (await buy(U, 1)).err === 'Lengkapi nama, WhatsApp, dan alamat dulu.');
  for (const [k, v] of [['p_name', 'x'], ['p_phone', '021555'], ['p_phone', '+1 555 123 4567'], ['p_address', 'Jl'], ['p_city', ''], ['p_province', null], ['p_postcode', '12a']])
    check(`profil ${k}=${v} ditolak`, (await me(U, 'save_my_profile', { ...P, [k]: v })).code === 'CT422');
  const legacy = (await q(`insert into customers (name, phone, address) values ('Rina Lama','081234567890','Jl. Rahasia') returning id`))[0].id;
  r = await me(U, 'save_my_profile', P);
  check('profil tersimpan', r.ok, r.err);
  const cust = r.r;
  const row = (await q('select * from customers where id=$1', [cust]))[0];
  check('nomor dinormalisasi dan belum terverifikasi', row.phone === '6281234567890' && row.phone_normalized === row.phone && row.phone_verification_status === 'unverified');
  check('data lama tidak disambungkan', cust !== legacy && (await q('select auth_user_id a, name n from customers where id=$1', [legacy]))[0].a === null);
  check('pelanggan hanya melihat datanya', (await as('authenticated', U, 'select id from customers')).rows.map((x) => x.id).join() === cust);
  check('simpan lagi tidak membuat baris baru', (await me(U, 'save_my_profile', { ...P, p_name: 'Rina W' })).r === cust);
  await q(`update customers set phone_verification_status='manually_verified', phone_verified_at=now() where id=$1`, [cust]);
  await me(U, 'save_my_profile', P);
  check('nomor sama tetap terverifikasi', (await q('select phone_verification_status s from customers where id=$1', [cust]))[0].s === 'manually_verified');
  await me(U, 'save_my_profile', { ...P, p_phone: '081299990000' });
  check('ganti nomor menghapus verifikasi', (await q('select phone_verification_status s, phone_verified_at v from customers where id=$1', [cust]))[0].v === null);
  check('pelanggan tidak bisa mengubah tabel langsung', ((x) => !x.ok || x.rows.length === 0)(await as('authenticated', U, `update customers set phone_verification_status='otp_verified' where id=$1 returning id`, [cust])));
  check('keranjang dan tamu tersambung ke pelanggan', (await q(`select customer_id c from shopping_carts where auth_user_id=$1`, [U]))[0].c === cust && (await q('select conversion_status s from store_visitors where visitor_token_hash=$1', [T]))[0].s === 'customer');

  // --- gabung ----------------------------------------------------------------------------
  T = await guest([[A, null, 9], [B, null, 1]], 'Kirim pagi');
  r = await claim(T, U);
  c = await cartOf(U);
  const line = (p) => c.items.find((i) => i.product_id === p);
  check('gabung menjumlahkan barang sama', r.r.merged === true && line(A).quantity === 11 && line(B).quantity === 1 && line(V).quantity === 1, JSON.stringify(c.items.map((i) => i.quantity)));
  check('kelebihan stok ditandai, bukan dibuang', line(A).state === 'insufficient' && line(A).stock === 10);
  check('catatan digabung', c.notes === 'Bungkus kado\nKirim pagi', c.notes);
  check('keranjang tamu tidak tertinggal', (await q(`select count(*)::int n from shopping_carts where cart_status='active'`))[0].n === 1);
  T = await guest([[B, null, 1]]);
  let all = await Promise.all([claim(T, U), claim(T, U), claim(T, U2), claim(T, U)]);
  check('klaim bersamaan hanya sekali', all.every((x) => x.ok) && all.filter((x) => x.r.claimed).length === 1, JSON.stringify(all));
  const b1 = (await cartOf(U)).items.find((i) => i.product_id === B).quantity + ((await cartOf(U2)).items[0]?.quantity ?? 0);
  check('jumlah tidak berlipat', b1 === 2, b1);
  const [T1, T2] = [await guest([[A, null, 1]]), await guest([[A, null, 1]])];
  all = await Promise.all([claim(T1, U3), claim(T2, U3)]);
  check('dua token ke akun baru bersamaan', all.every((x) => x.ok) && (await cartOf(U3)).total_quantity === 2, JSON.stringify(all.map((x) => x.err)));

  // --- keranjang akun ------------------------------------------------------------------------
  c = await cartOf(U);
  check('stok kurang menolak checkout', (await buy(U, 1)).code === 'CT409' && (await cartOf(U)).items.length === 3);
  await me(U, 'my_cart_update', { p_item_id: line(A).id, p_quantity: 2 });
  await me(U, 'my_cart_update', { p_item_id: line(B).id, p_quantity: 1 });
  r = await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 1 });
  check('ubah dan tambah setelah login', r.ok && r.r.items.find((i) => i.product_id === A).quantity === 3, r.err);
  check('tidak bisa mengubah keranjang orang lain', (await me(U2, 'my_cart_update', { p_item_id: line(A).id, p_quantity: 1 })).code === 'CT409');
  check('stok tetap dijaga', (await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 8 })).code === 'CT409');

  // --- pratinjau ----------------------------------------------------------------------------
  // 3x50000 + 33333 + 45000 = 228333; PPN 11% = 25117; berat 500*5 = 2500 g -> 10000 + 2*8000
  r = await me(U, 'web_checkout_preview', ship);
  const total = 228333 + 25117 + 26000;
  check('pratinjau total', r.ok && r.r.subtotal === 228333 && r.r.tax === 25117 && r.r.shipping_fee === 26000 && r.r.total === total, JSON.stringify(r));
  check('cara bayar yang berlaku', r.r.payments.join() === 'bank_transfer,qris,cod', r.r.payments);
  r = await me(U, 'web_checkout_preview', { p_shipping_mode: 'pickup' });
  check('ambil di toko tanpa ongkir dan tanpa COD', r.r.shipping_fee === 0 && r.r.payments.join() === 'bank_transfer,qris', JSON.stringify(r));
  check('tujuan tanpa tarif', (await me(U, 'web_checkout_preview', { ...ship, p_province_code: '99' })).code === 'CT422');
  check('mode manual ditolak', (await me(U, 'web_checkout_preview', { p_shipping_mode: 'manual' })).code === 'CT422');
  check('pilihan kurir', (await as('authenticated', U, 'select * from web_shipping_options()')).rows.length === 2);

  // --- penolakan mempertahankan keranjang --------------------------------------------------------
  const before = JSON.stringify(await cartOf(U));
  check('total salah ditolak', (await buy(U, total - 1000)).code === 'CT409');
  check('tunai ditolak', (await buy(U, total, { p_payment_method: 'cash' })).code === 'CT422');
  check('COD ambil di toko ditolak', (await buy(U, 228333 + 25117 + 3000, { p_payment_method: 'cod', p_shipping_mode: 'pickup' })).code === 'CT422');
  await q('update store_settings set qris_max_amount=1000');
  check('QRIS di atas batas ditolak', (await buy(U, total, { p_payment_method: 'qris' })).code === 'CT422');
  await q('update products set base_price=60000 where id=$1', [A]);
  check('harga berubah ditolak', (await buy(U, total)).code === 'CT409');
  await q('update products set base_price=50000, is_active=false where id=$1', [A]);
  check('produk nonaktif ditolak', /tidak dijual/.test((await buy(U, total)).err));
  await q('update products set is_active=true where id=$1', [A]);
  check('gagal mempertahankan keranjang', JSON.stringify(await cartOf(U)) === before);
  check('gagal tidak membuat pesanan atau memotong stok', (await q('select count(*)::int n from orders'))[0].n === 0 && (await stock(A)) === 10);
  check('gagal tidak memakai nomor', (await q('select count(*)::int n from order_number_counters'))[0].n === 0);

  // --- berhasil, kiriman ganda ------------------------------------------------------------------
  const key = uuid();
  all = await Promise.all(Array.from({ length: 5 }, () => buy(U, total, { p_idempotency_key: key })));
  check('kunci sama menghasilkan satu pesanan', all.every((x) => x.ok && x.r === all[0].r) && (await q('select count(*)::int n from orders'))[0].n === 1, JSON.stringify(all.map((x) => x.err)));
  const o = (await q('select * from orders where id=$1', [all[0].r]))[0];
  check('nomor dan sumber web', /^WEB-\d{8}-\d{4}$/.test(o.custom_order_id) && o.source === 'web' && o.status === 'pending', o.custom_order_id);
  check('uang pesanan', o.total_amount === total && o.remaining_balance === total && o.paid_amount === 0 && o.tax_amount === 25117 && o.shipping_fee === 26000);
  check('penerima dan catatan', o.recipient_province === 'DKI Jakarta' && o.recipient_city === 'Jakarta Selatan' && o.customer_id === cust && o.notes.startsWith('Bungkus kado') && o.recipient_address.endsWith('12345'));
  check('stok dipotong sekali', (await stock(A)) === 7 && (await stock(B)) === 4 && (await stock(V, V1)) === 6 && (await stock(V)) === 6);
  check('baris pesanan', (await q('select sum(line_total) s, count(*)::int n from order_items where order_id=$1', [o.id]))[0].s === 228333);
  check('keranjang kosong setelah berhasil', (await cartOf(U)).items.length === 0 && (await q(`select count(*)::int n from shopping_carts where cart_status='converted_to_order'`))[0].n === 1);
  check('catatan terlambat tidak membuat keranjang baru', (await me(U, 'my_cart_notes', { p_notes: 'telat' })).code === 'CT409' && (await cartOf(U)).notes === '');
  check('ubah tanpa keranjang ditolak', (await me(U, 'my_cart_update', { p_item_id: uuid(), p_quantity: 1 })).code === 'CT409');
  check('kunci baru tidak membuat pesanan kedua', (await buy(U, total)).code === 'CT409');
  await me(U2, 'save_my_profile', { ...P, p_phone: '081277778888' });
  check('kunci milik orang lain ditolak', (await buy(U2, total, { p_idempotency_key: key })).code === '22023');
  check('riwayat milik sendiri', (await as('authenticated', U, 'select * from my_orders()')).rows.length === 1 && (await as('authenticated', U2, 'select * from my_orders()')).rows.length === 0);
  check('tabel pesanan tertutup untuk pelanggan', (await as('authenticated', U, 'select * from orders')).rows.length === 0);

  // --- rebutan stok terakhir, dua kunci dari satu keranjang -----------------------------------------
  const L = await prod('Langka', 20000, 1);
  await me(U3, 'save_my_profile', { ...P, p_phone: '081266665555' });
  for (const i of (await cartOf(U3)).items) await me(U3, 'my_cart_update', { p_item_id: i.id, p_quantity: 0 });
  for (const i of (await cartOf(U2)).items) await me(U2, 'my_cart_update', { p_item_id: i.id, p_quantity: 0 });
  for (const u of [U2, U3]) await me(u, 'my_cart_add', { p_product_id: L, p_variant_id: null, p_quantity: 1 });
  all = await Promise.all([U2, U3].map((u) => buy(u, 22200, { p_shipping_mode: 'pickup' })));
  check('stok terakhir hanya untuk satu orang', all.filter((x) => x.ok).length === 1 && (await stock(L)) === 0, JSON.stringify(all.map((x) => x.err)));
  await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 1 });
  all = await Promise.all([1, 2, 3].map(() => buy(U, 55500, { p_shipping_mode: 'pickup' })));
  check('dua tab dengan kunci berbeda tetap satu pesanan', all.filter((x) => x.ok).length === 1 && (await stock(A)) === 6, JSON.stringify(all.map((x) => x.err)));

  // --- COD, kota spesifik, batas belum bayar ------------------------------------------------------------
  await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 1 });
  r = await buy(U, 50000 + 5500 + 15000 + 3000, { p_payment_method: 'cod', p_province_code: '32', p_city_code: '3273' });
  const cod = r.ok ? (await q('select * from orders where id=$1', [r.r]))[0] : {};
  check('COD ke kota bertarif', cod.cod_fee === 3000 && cod.recipient_city === 'Kota Bandung' && cod.recipient_province === 'Jawa Barat' && cod.status === 'pending', r.err);
  for (let i = 0; i < 2; i++) {
    await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 1 });
    await buy(U, 55500, { p_shipping_mode: 'pickup' });
  }
  await me(U, 'my_cart_add', { p_product_id: A, p_variant_id: null, p_quantity: 1 });
  check('pesanan belum bayar keenam ditolak', /belum dibayar/.test((await buy(U, 55500, { p_shipping_mode: 'pickup' })).err));

  // --- admin mengelola pesanan web ------------------------------------------------------------------------
  const boss = await user('boss@x');
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [boss]);
  check('admin melihat pesanan web', (await as('authenticated', boss, `select * from orders where source='web' and id=$1`, [o.id])).rows.length === 1);
  r = await me(boss, 'record_order_payment', { p_idempotency_key: uuid(), p_order_id: o.id, p_amount: total, p_payment_method: 'bank_transfer' });
  check('pembayaran membuat status paid', r.ok && (await q('select status s from orders where id=$1', [o.id]))[0].s === 'paid', r.err);
  check('struk publik pesanan web', (await as('anon', null, 'select public_receipt($1) r', [o.id])).r.number === o.custom_order_id);
  const s0 = await stock(A);
  r = await as('authenticated', boss, `select close_order($1, 'cancelled', true, false, 'uji') r`, [cod.id]);
  check('batal mengembalikan stok', r.ok && (await stock(A)) === s0 + 1, r.err);

  // --- izin -------------------------------------------------------------------------------------------------
  const own = ['save_my_profile', 'my_cart_get', 'my_cart_add', 'my_cart_update', 'my_cart_notes', 'web_shipping_options', 'web_checkout_preview', 'web_checkout', 'my_orders'];
  const inner = ['my_complete_customer', 'my_cart_id', 'web_payment_allowed', 'web_checkout_totals', 'guest_cart_claim'];
  for (const f of [...own, ...inner]) {
    const [s] = await q(`select oid::regprocedure::text sig from pg_proc where proname=$1`, [f]);
    const can = async (role) => (await q('select has_function_privilege($1,$2,$3) ok', [role, s.sig, 'execute']))[0].ok;
    check(`${f} tertutup untuk anon`, !(await can('anon')));
    check(`${f} untuk akun login`, (await can('authenticated')) === own.includes(f));
  }
  check('tidak ada kolom JSON', (await q(`select 1 from information_schema.columns where table_schema='public' and data_type in ('json','jsonb')`)).length === 0);
} catch (e) {
  failed++;
  console.log('ERROR', e);
} finally {
  await pool.end();
  // Windows kadang masih mengunci folder data sesaat setelah Postgres berhenti; itu bukan kegagalan uji.
  await server.stop().catch((e) => { if (e.code !== 'EBUSY') throw e; });
}
console.log(`${passed} lulus, ${failed} gagal`);
process.exit(failed ? 1 : 0);
