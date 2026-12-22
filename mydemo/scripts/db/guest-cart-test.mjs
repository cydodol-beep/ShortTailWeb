// Uji Fase 9.1 (migrasi 1000): keranjang tamu, token, stok, sesi bersamaan, izin.
// Cara pakai sama dengan orders-test.mjs: node guest-cart-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { createHash, randomBytes } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = process.argv[2];
let failed = 0;
let passed = 0;
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    console.log(`FAIL  ${name}  [${String(detail).slice(0, 300)}]`);
  }
};
const port = 55437;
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
  // storage tiruan: cukup untuk memeriksa aturan folder foto produk.
  await pool.query(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth; create schema storage;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    create table storage.objects (id uuid primary key default gen_random_uuid(), bucket_id text, name text);
    alter table storage.objects enable row level security;
    create function storage.foldername(name text) returns text[] language sql immutable as $$ select (string_to_array(name, '/'))[1:array_length(string_to_array(name, '/'), 1) - 1] $$;
    grant usage on schema public, auth, storage to anon, authenticated, service_role;
    grant all on storage.objects to anon, authenticated;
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
  const rpc = (fn, args, role = 'service_role', user) => {
    const k = Object.keys(args);
    return as(role, user, `select ${fn}(${k.map((x, i) => `${x} => $${i + 1}`).join(', ')}) as r`, Object.values(args));
  };
  const H = () => createHash('sha256').update(randomBytes(32)).digest('hex');
  const add = (t, p, v, n, fresh = H()) => rpc('guest_cart_add', { p_token_hash: t, p_new_token_hash: fresh, p_product_id: p, p_variant_id: v, p_quantity: n });
  const upd = (t, i, n, v = null) => rpc('guest_cart_update', { p_token_hash: t, p_item_id: i, p_quantity: n, p_variant_id: v });
  const get = (t) => rpc('guest_cart_get', { p_token_hash: t });
  const prod = async (n, price, st, hv = false) =>
    (await q('insert into products (name, base_price, stock_quantity, has_variants) values ($1,$2,$3,$4) returning id', [n, price, st, hv]))[0].id;
  const vari = async (p, n, adj, st) =>
    (await q('insert into product_variants (product_id, variant_name, price_adjustment, stock_quantity) values ($1,$2,$3,$4) returning id', [p, n, adj, st]))[0].id;
  const A = await prod('Nametag', 50000, 10);
  const B = await prod('Kalung', 33333, 3);
  const V = await prod('Paspor', 40000, 7, true);
  const V1 = await vari(V, 'Biru', 5000, 5);
  const V2 = await vari(V, 'Merah', 0, 2);
  const other = await vari(await prod('Lain', 1000, 5, true), 'X', 0, 5);

  // --- buat tamu dan isi keranjang --------------------------------------------------
  const T = H();
  let r = await add(null, T, null, 1);
  check('produk kosong ditolak', !r.ok);
  r = await add(null, A, null, 2, T);
  check('tambah pertama membuat tamu', r.ok && r.r.issued === true, r.err);
  check('subtotal dari harga katalog', r.r?.cart.subtotal === 100000, JSON.stringify(r.r));
  r = await add(T, A, null, 1);
  check('tamu yang sama dipakai lagi', r.ok && r.r.issued === false && r.r.cart.items.length === 1 && r.r.cart.items[0].quantity === 3, JSON.stringify(r));
  r = await get(T);
  check('dibaca ulang sama (refresh)', r.ok && r.r.total_quantity === 3 && r.r.items[0].state === 'ok', JSON.stringify(r));
  check('hanya hash yang tersimpan', (await q('select visitor_token_hash h from store_visitors'))[0].h === T);

  // --- validasi produk, varian, jumlah ------------------------------------------------
  check('varian wajib dipilih', (await add(T, V, null, 1)).err === 'Pilih varian terlebih dahulu.');
  check('varian produk lain ditolak', (await add(T, V, other, 1)).code === 'CT422');
  check('produk tanpa varian menolak varian', (await add(T, A, V1, 1)).code === 'CT422');
  for (const n of [0, -1, null, 1000]) check(`jumlah ${n} ditolak`, (await add(T, A, null, n)).code === 'CT422');
  check('produk tidak dikenal ditolak', (await add(T, '00000000-0000-4000-8000-000000000000', null, 1)).code === 'CT422');
  r = await add(T, A, null, 8);
  check('gabungan melebihi stok ditolak', r.code === 'CT409' && r.err === 'Stok hanya tersisa 10.', r.err);
  check('keranjang tetap setelah ditolak', (await get(T)).r.total_quantity === 3);
  const T0 = H();
  await add(null, B, null, 99, T0);
  check('tambah gagal tidak meninggalkan tamu', (await q('select 1 from store_visitors where visitor_token_hash=$1', [T0])).length === 0);

  // --- varian -----------------------------------------------------------------------
  r = await add(T, V, V1, 2);
  let line = r.r.cart.items.find((i) => i.variant_id === V1);
  check('harga varian = dasar + selisih', line?.unit_price === 45000 && line.variant_name === 'Biru', JSON.stringify(line));
  r = await upd(T, line.id, 2, V2);
  line = r.r?.items.find((i) => i.product_id === V);
  check('ganti varian', r.ok && line.variant_id === V2 && line.unit_price === 40000 && r.r.items.length === 2, r.err);
  check('ganti varian melebihi stok ditolak', (await upd(T, line.id, 3, V2)).code === 'CT409');
  await add(T, V, V1, 1);
  const blue = (await get(T)).r.items.find((i) => i.variant_id === V1);
  check('gabung varian melebihi stok ditolak', (await upd(T, blue.id, 1, V2)).code === 'CT409');
  r = await upd(T, line.id, 2, V1);
  check('gabung varian menjumlahkan', r.ok && r.r.items.length === 2 && r.r.items.find((i) => i.variant_id === V1).quantity === 3, JSON.stringify(r));
  check('ganti ke varian produk lain ditolak', (await upd(T, blue.id, 1, other)).code === 'CT422');

  // --- jumlah, hapus, catatan ----------------------------------------------------------
  const nt = (await get(T)).r.items.find((i) => i.product_id === A);
  check('ubah jumlah', (await upd(T, nt.id, 5)).r.items.find((i) => i.id === nt.id).quantity === 5);
  check('ubah jumlah melebihi stok ditolak', (await upd(T, nt.id, 11)).code === 'CT409');
  r = await rpc('guest_cart_notes', { p_token_hash: T, p_notes: '  Bungkus kado  ' });
  check('catatan tersimpan', r.ok && r.r.notes === 'Bungkus kado', r.err);
  check('catatan terlalu panjang ditolak', (await rpc('guest_cart_notes', { p_token_hash: T, p_notes: 'x'.repeat(501) })).code === 'CT422');
  check('hapus barang', (await upd(T, blue.id, 0)).r.items.length === 1);
  check('hapus dua kali tidak gagal', (await upd(T, blue.id, 0)).ok);

  // --- stok, harga, dan status berubah ---------------------------------------------------
  await q('update products set stock_quantity=2, base_price=60000 where id=$1', [A]);
  r = await get(T);
  check('stok berkurang ditandai', r.r.items[0].state === 'insufficient' && r.r.items[0].stock === 2 && r.r.items[0].quantity === 5);
  check('harga berubah ditandai', r.r.items[0].unit_price === 60000 && r.r.items[0].previous_price === 50000);
  r = await upd(T, nt.id, 2);
  check('setelah disesuaikan jadi ok', r.ok && r.r.items[0].state === 'ok' && r.r.items[0].previous_price === null && r.r.subtotal === 120000, JSON.stringify(r));
  await q('update products set stock_quantity=0 where id=$1', [A]);
  r = await get(T);
  check('stok habis ditandai dan tidak ikut subtotal', r.r.items[0].state === 'out_of_stock' && r.r.subtotal === 0);
  await q('update products set stock_quantity=10, is_active=false where id=$1', [A]);
  check('produk nonaktif ditandai', (await get(T)).r.items[0].state === 'unavailable');
  check('produk nonaktif tidak bisa ditambah', (await add(T, A, null, 1)).code === 'CT422');
  await q('update products set is_active=true, base_price=50000 where id=$1', [A]);
  await q('update product_variants set is_active=false where id=$1', [V2]);
  check('varian nonaktif tidak bisa ditambah', (await add(T, V, V2, 1)).code === 'CT422');

  // --- token -------------------------------------------------------------------------
  const T2 = H();
  await add(null, B, null, 1, T2);
  const mine = (await get(T2)).r;
  check('tamu lain punya keranjang sendiri', mine.items.length === 1 && mine.items[0].product_id === B);
  check('barang tamu lain tidak bisa diubah', (await upd(T2, nt.id, 1)).code === 'CT409' && (await get(T)).r.items[0].quantity === 2);
  check('barang tamu lain tidak bisa dihapus', (await upd(T2, nt.id, 0)).ok && (await get(T)).r.items.length === 1);
  check('token salah ditolak', (await get(H())).code === 'CT404');
  check('token kosong ditolak', (await get(null)).code === 'CT404' && (await get('abc')).code === 'CT404');
  await q(`update store_visitors set first_seen_at = now() - interval '40 days', expires_at = now() - interval '1 minute' where visitor_token_hash=$1`, [T2]);
  check('token kedaluwarsa ditolak', (await get(T2)).code === 'CT404' && (await upd(T2, mine.items[0].id, 2)).code === 'CT404');
  const T3 = H();
  r = await add(T2, B, null, 1, T3);
  check('token kedaluwarsa diganti token baru', r.ok && r.r.issued === true && (await get(T3)).ok, r.err);
  await q(`update store_visitors set conversion_status='customer' where visitor_token_hash=$1`, [T3]);
  check('token yang sudah dipakai login ditolak', (await get(T3)).code === 'CT404');
  await q(`update store_visitors set last_seen_at = now() - interval '20 days', expires_at = now() + interval '10 days' where visitor_token_hash=$1`, [T]);
  await get(T);
  check('kunjungan memperpanjang masa berlaku', (await q(`select expires_at > now() + interval '29 days' ok from store_visitors where visitor_token_hash=$1`, [T]))[0].ok);

  // --- bersamaan -----------------------------------------------------------------------
  const C = await prod('Bersama', 1000, 10);
  const T4 = H();
  await add(null, C, null, 1, T4);
  let all = await Promise.all(Array.from({ length: 15 }, () => add(T4, C, null, 1)));
  r = await get(T4);
  check('15 tambah bersamaan berhenti di stok', r.r.items[0].quantity === 10 && all.filter((x) => x.ok).length === 9, `${r.r.items[0].quantity} ${all.filter((x) => x.ok).length}`);
  check('sisanya ditolak karena stok', all.filter((x) => !x.ok).every((x) => x.code === 'CT409'), JSON.stringify(all.find((x) => !x.ok && x.code !== 'CT409')));
  await q(`update shopping_carts set cart_status='abandoned' where visitor_id=(select id from store_visitors where visitor_token_hash=$1)`, [T4]);
  all = await Promise.all(Array.from({ length: 6 }, () => add(T4, C, null, 1)));
  check('keranjang baru bersamaan tetap satu', all.every((x) => x.ok) && (await q(`select count(*)::int n from shopping_carts where cart_status='active' and visitor_id=(select id from store_visitors where visitor_token_hash=$1)`, [T4]))[0].n === 1, all.find((x) => !x.ok)?.err);
  const four = (await get(T4)).r.items[0];
  all = await Promise.all([upd(T4, four.id, 0), upd(T4, four.id, 3), add(T4, C, null, 1)]);
  check('hapus, ubah, dan tambah bersamaan tidak macet', all.every((x) => x.ok || x.code === 'CT409'), JSON.stringify(all.map((x) => x.err)));

  // --- batas 50 jenis --------------------------------------------------------------------
  const T5 = H();
  const many = (await q(`insert into products (name, base_price, stock_quantity) select 'P'||n, 1000, 5 from generate_series(1,51) n returning id`)).map((x) => x.id);
  await add(null, many[0], null, 1, T5);
  for (const p of many.slice(1, 50)) await add(T5, p, null, 1);
  check('jenis ke-51 ditolak', (await add(T5, many[50], null, 1)).code === 'CT422' && (await get(T5)).r.items.length === 50);
  check('jenis yang sudah ada tetap bisa ditambah', (await add(T5, many[0], null, 1)).ok);

  // --- pembersihan ------------------------------------------------------------------------
  await q(`update store_visitors set first_seen_at = now() - interval '60 days', expires_at = now() - interval '8 days' where visitor_token_hash=$1`, [T5]);
  await q(`update shopping_carts set expires_at = now() - interval '8 days' where visitor_id=(select id from store_visitors where visitor_token_hash=$1)`, [T5]);
  await add(null, C, null, 1);
  check('data tamu lama terhapus', (await q('select 1 from store_visitors where visitor_token_hash=$1', [T5])).length === 0 && (await q('select 1 from shopping_cart_items where product_id=$1', [many[5]])).length === 0);
  check('tamu yang masih berlaku tetap ada', (await get(T)).ok);
  check('tidak ada keranjang yatim', (await q('select 1 from shopping_carts where visitor_id is null and customer_id is null and auth_user_id is null')).length === 0);

  // --- izin --------------------------------------------------------------------------------
  const [admin, plain] = (await q(`insert into auth.users (email) values ('a'),('b') returning id`)).map((x) => x.id);
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [admin]);
  const fns = await q(`select proname n, pronargs a, oid::regprocedure::text sig from pg_proc where pronamespace='public'::regnamespace and (proname like 'cart\\_%' or proname like 'guest\\_%' or proname='cleanup_guest_carts') and proname <> 'guest_cart_claim'`);
  // 13 fungsi keranjang + guest_rate_hit (batas laju, migrasi 1600).
  check('14 fungsi keranjang ada', fns.length === 14, fns.length);
  for (const f of fns) {
    const can = async (role) => (await q('select has_function_privilege($1, $2, $3) ok', [role, f.sig, 'execute']))[0].ok;
    check(`${f.n} tertutup untuk anon dan akun login`, !(await can('anon')) && !(await can('authenticated')));
    check(`${f.n} service_role sesuai`, (await can('service_role')) === ((f.n.startsWith('guest_cart_') || f.n === 'guest_rate_hit') && f.n !== 'guest_cart_id') || (f.n === 'guest_cart_id' && !(await can('service_role'))));
  }
  for (const t of ['store_visitors', 'shopping_carts', 'shopping_cart_items']) {
    check(`anon tidak bisa membaca ${t}`, (await as('anon', null, `select * from ${t}`)).code === '42501');
    check(`anon tidak bisa menulis ${t}`, (await as('anon', null, `delete from ${t}`)).code === '42501');
  }
  check('akun login tidak bisa membaca tamu', (await as('authenticated', plain, 'select * from store_visitors')).code === '42501');
  check('akun login tidak melihat keranjang tamu', (await as('authenticated', plain, 'select * from shopping_carts')).rows?.length === 0);
  check('akun login tidak bisa mengubah keranjang', (await as('authenticated', plain, 'update shopping_carts set order_notes=null')).code === '42501');

  // --- folder foto produk -------------------------------------------------------------------
  const put = (u, name, bucket = 'media-incoming') => as('authenticated', u, 'insert into storage.objects (bucket_id, name) values ($1,$2)', [bucket, name]);
  check('admin produk menaruh foto di foldernya', (await put(admin, `${admin}/a.png`)).ok);
  check('admin produk tidak menaruh di folder lain', !(await put(admin, `${plain}/a.png`)).ok);
  check('admin tidak menulis langsung ke store-media', !(await put(admin, `${admin}/a.webp`, 'store-media')).ok);
  check('akun biasa tidak bisa menaruh foto', !(await put(plain, `${plain}/a.png`)).ok);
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
