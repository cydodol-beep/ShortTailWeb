// Fase 12: audit keamanan menyeluruh di Postgres lokal.
// Menjalankan semua migrasi, mengisi data contoh, lalu menguji setiap tabel, view, dan fungsi
// sebagai: anon, pelanggan, admin tanpa izin, admin nonaktif.
// Cara pakai: node security-audit-test.mjs <folder mydemo> [laporan.json]
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const ROOT = process.argv[2];
const OUT = process.argv[3];
let failed = 0;
let passed = 0;
const fails = [];
const check = (name, ok, detail = '') => {
  if (ok) passed++;
  else {
    failed++;
    fails.push(name);
    console.log(`FAIL  ${name}  [${String(detail).slice(0, 400)}]`);
  }
};
const port = 55447;
const server = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), 'st-sec-')), 'data'),
  user: 'postgres', password: 'x', port, persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {},
});
await server.initialise();
await server.start();
const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres', max: 10 });
const q = async (sql, p) => (await pool.query(sql, p)).rows;

// Tabel dan fungsi yang memang boleh dibaca/dipanggil publik. Selain ini dianggap privat.
// Hasil tinjauan Fase 12 (2026-12-22):
// - store_settings: nama, rekening, QRIS, ongkir dibutuhkan halaman checkout publik.
const PUBLIC_READ = new Set(['products', 'product_variants', 'categories', 'shipping_methods', 'shipping_method_rates', 'store_settings']);
// Fungsi yang sengaja terbuka untuk pengunjung tanpa login. Dokumen publik memakai id/token acak dan
// menyamarkan data pribadi (diuji di orders-test, consignment-test, pets-test).
const ANON_RPC = new Set([
  'public_pet', 'public_receipt', 'public_consignment_receipt', 'public_consignment_document',
  'shipping_quote', 'is_qris_eligible', 'submit_reseller_registration',
]);
// Fungsi SECURITY DEFINER untuk pengguna login yang dijaga lewat helper lain:
// my_cart_* lewat my_cart_id() (auth.uid), pet_has_link hanya mengembalikan ya/tidak untuk satu id.
const GUARDED_BY_HELPER = new Set(['my_cart_get', 'my_cart_add', 'my_cart_update', 'my_cart_notes', 'pet_has_link']);
// Baris milik sendiri yang boleh terlihat per peran (selain tabel publik).
const OWN_ROWS = {
  pelanggan: { customers: 1, orders: 1, customer_pets: 1, profiles: 1 },
  admin_tanpa_izin: { profiles: 1, admin_user_roles: 1, admin_roles: Infinity, admin_permissions: Infinity },
  admin_nonaktif: { profiles: 1, admin_user_roles: 1 },
  anon: {},
};

const report = { tables: {}, functions: {}, views: {}, static: {} };

try {
  await pool.query(`
    create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}');
    create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema public, auth to anon, authenticated, service_role;
    grant execute on function auth.uid() to anon, authenticated, service_role;
    alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;
    alter default privileges in schema public grant execute on functions to anon, authenticated, service_role;`);
  const dir = join(ROOT, 'supabase/migrations');
  for (const f of readdirSync(dir).filter((f) => f.endsWith('.sql') && !f.includes('media_buckets')).sort()) {
    await pool.query(readFileSync(join(dir, f), 'utf8'));
  }

  // --- akun ---
  const user = async (id, email) => q('insert into auth.users (id, email) values ($1,$2)', [id, email]);
  const MASTER = '11111111-1111-4111-8111-111111111111';
  const ZERO = '44444444-4444-4444-8444-444444444444'; // admin aktif, role tanpa izin apa pun
  const DEAD = '55555555-5555-4555-8555-555555555555'; // supervisor yang dinonaktifkan
  const CUST = '33333333-3333-4333-8333-333333333333'; // pelanggan dengan data sendiri
  const CUST2 = '66666666-6666-4666-8666-666666666666'; // pelanggan lain
  for (const [id, e] of [[MASTER, 'm@x'], [ZERO, 'z@x'], [DEAD, 'd@x'], [CUST, 'c@x'], [CUST2, 'c2@x']]) await user(id, e);
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [MASTER]);
  // Role kode hanya boleh dari daftar tetap: pakai staff_admin dan kosongkan izinnya.
  await q(`delete from admin_role_permissions where role_id=(select id from admin_roles where code='staff_admin')`);
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $2 from admin_roles where code='staff_admin'`, [ZERO, MASTER]);
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $2 from admin_roles where code='supervisor_admin'`, [DEAD, MASTER]);
  await q(`update admin_user_roles set is_active=false where user_id=$1`, [DEAD]);

  // --- data contoh ---
  await pool.query(`
    insert into categories (name, slug) values ('Nametag','nametag');
    insert into products (name, sku, category_id, base_price, stock_quantity, unit_weight_grams) select 'Nametag','NT-01',id,50000,10,300 from categories;
    insert into customers (name, phone, address, city, province, is_reseller) values ('Budi','081234567890','Jl. Uji 1','Jakarta','DKI Jakarta',true);
    insert into customers (name, phone, address, city, province, auth_user_id) values ('Rina','081277776666','Jl. Rahasia 9','Jakarta','DKI Jakarta','${CUST}');
    insert into customers (name, phone, address, city, province, auth_user_id) values ('Sari','081255554444','Jl. Lain 2','Bandung','Jawa Barat','${CUST2}');
    insert into shipping_methods (name,courier_code,service_code) values ('JNE REG','jne','REG');
    update store_settings set tax_rate=0, bank_name='BCA', bank_account_number='1234567890', bank_account_name='Toko Uji';`);

  async function as(role, userId, sql, params = [], keep = false) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [userId ?? '']);
      await c.query(`set local role ${role}`);
      const res = await c.query(sql, params);
      await c.query(keep ? 'commit' : 'rollback');
      return { ok: true, rows: res.rows, n: res.rowCount };
    } catch (e) {
      await c.query('rollback');
      return { ok: false, err: e.message, code: e.code };
    } finally {
      c.release();
    }
  }
  // Pesanan oleh master untuk pelanggan Budi dan Rina, lewat RPC asli.
  const prod = (await q(`select id, base_price from products limit 1`))[0];
  const items = JSON.stringify([{ product_id: prod.id, variant_id: null, quantity: 1, discount_type: 'none', discount_value: 0 }]);
  for (const name of ['Budi', 'Rina']) {
    const cu = (await q(`select id, phone from customers where name=$1`, [name]))[0];
    const r = await as('authenticated', MASTER, `select pos_save_order(p_idempotency_key=>gen_random_uuid(), p_items=>$1::jsonb, p_expected_total=>$2, p_payment_method=>'cash', p_payment_mode=>'full', p_customer_id=>$3, p_recipient_name=>$4, p_recipient_phone=>$5, p_recipient_address=>'Jl. Uji Nomor 1 RT 02', p_recipient_city=>'Jakarta', p_recipient_province=>'DKI Jakarta') id`, [items, Number(prod.base_price), cu.id, name, cu.phone], true);
    check(`seed pesanan ${name}`, r.ok, r.err);
  }
  // Anabul milik Rina (lewat RPC pelanggan bila ada, jika tidak langsung).
  const rinaId = (await q(`select id from customers where name='Rina'`))[0].id;
  await q(`insert into customer_pets (customer_id, pet_name, pet_type) values ($1, 'Tikko', 'dog')`, [rinaId]);

  const ROLES = [
    ['anon', 'anon', null],
    ['pelanggan', 'authenticated', CUST],
    ['admin_tanpa_izin', 'authenticated', ZERO],
    ['admin_nonaktif', 'authenticated', DEAD],
  ];

  // ================= A. Pemeriksaan katalog =================
  const tables = (await q(`select c.relname t, c.relrowsecurity rls, c.relforcerowsecurity frc from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' order by 1`));
  for (const t of tables) check(`RLS aktif: ${t.t}`, t.rls);
  report.static.tables = tables.length;

  const jsonCols = await q(`select table_name, column_name from information_schema.columns where table_schema='public' and data_type in ('json','jsonb') and table_name in (select relname from pg_class where relkind='r')`);
  check('tidak ada kolom JSON/JSONB di tabel', jsonCols.length === 0, JSON.stringify(jsonCols));

  const views = await q(`select c.relname v, coalesce((select option_value from pg_options_to_table(c.reloptions) where option_name='security_invoker'),'false') inv,
      has_table_privilege('anon', c.oid, 'select') anon_sel, has_table_privilege('authenticated', c.oid, 'select') auth_sel
      from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind in ('v','m') order by 1`);
  for (const v of views) {
    report.views[v.v] = v;
    check(`view ${v.v}: tidak bisa dibaca anon/authenticated tanpa security_invoker`, v.inv === 'true' || (!v.anon_sel && !v.auth_sel), JSON.stringify(v));
  }

  const funcs = await q(`select p.oid, p.proname name, pg_get_function_identity_arguments(p.oid) args, p.prosecdef definer,
      array_to_string(p.proconfig, ',') cfg, p.prosrc src, p.prorettype::regtype::text ret, p.pronargs nargs,
      has_function_privilege('anon', p.oid, 'execute') anon_x, has_function_privilege('authenticated', p.oid, 'execute') auth_x
      from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.prokind='f' order by 1`);
  report.static.functions = funcs.length;
  const GUARD = /(require_permission|has_admin_permission|require_master|is_active_admin|is_master_admin|auth\.uid\(\))/;
  for (const f of funcs) {
    const tag = `${f.name}(${f.args})`;
    if (f.definer) check(`search_path terkunci: ${tag}`, /search_path=/.test(f.cfg ?? ''), f.cfg);
    if (f.ret === 'trigger') check(`fungsi trigger tidak bisa dipanggil anon: ${tag}`, !f.anon_x || !f.definer);
    if (f.anon_x && f.definer && f.ret !== 'trigger') check(`fungsi SECURITY DEFINER yang boleh anon ada di daftar publik: ${tag}`, ANON_RPC.has(f.name));
    if (f.auth_x && f.definer && f.ret !== 'trigger' && !ANON_RPC.has(f.name) && !GUARDED_BY_HELPER.has(f.name)) check(`fungsi SECURITY DEFINER punya penjaga izin/akun: ${tag}`, GUARD.test(f.src));
    report.functions[tag] = { definer: f.definer, anon: f.anon_x, authenticated: f.auth_x, guard: GUARD.test(f.src) };
  }

  // ================= B. Akses tabel langsung =================
  const totals = Object.fromEntries(await Promise.all(tables.map(async (t) => [t.t, Number((await q(`select count(*) n from public."${t.t}"`))[0].n)])));
  for (const t of tables.map((x) => x.t)) {
    report.tables[t] = { total: totals[t] };
    for (const [label, role, uid] of ROLES) {
      const sel = await as(role, uid, `select count(*)::int n from public."${t}"`);
      const seen = sel.ok ? sel.rows[0].n : 0;
      const del = await as(role, uid, `delete from public."${t}"`);
      const deleted = del.ok ? del.n : 0;
      const col = (await q(`select column_name from information_schema.columns where table_schema='public' and table_name=$1 order by ordinal_position limit 1`, [t]))[0].column_name;
      const upd = await as(role, uid, `update public."${t}" set "${col}"="${col}"`);
      const updated = upd.ok ? upd.n : 0;
      report.tables[t][label] = { lihat: seen, hapus: deleted, ubah: updated };
      const allowedSee = PUBLIC_READ.has(t) ? Infinity : OWN_ROWS[label][t] ?? 0;
      check(`${label} tidak melihat data privat ${t}`, seen <= allowedSee, `melihat ${seen} dari ${totals[t]}`);
      // Pemilik boleh menghapus anabulnya yang belum punya tag QR (kebijakan customer_pets_delete).
      check(`${label} tidak bisa menghapus ${t}`, deleted === 0 || (label === 'pelanggan' && t === 'customer_pets' && deleted <= 1), `${deleted} baris`);
      check(`${label} tidak bisa mengubah ${t} langsung`, updated === 0 || (label === 'pelanggan' && t === 'customers' && updated <= 1), `${updated} baris`);
    }
  }
  // Pelanggan hanya melihat baris miliknya.
  const own = await as('authenticated', CUST, `select name from customers`);
  check('pelanggan hanya melihat data dirinya', own.ok && own.rows.length === 1 && own.rows[0].name === 'Rina', JSON.stringify(own.rows ?? own.err));
  const ownOrders = await as('authenticated', CUST, `select recipient_name from orders`);
  check('pelanggan hanya melihat pesanannya', ownOrders.ok && ownOrders.rows.every((r) => r.recipient_name === 'Rina'), JSON.stringify(ownOrders.rows ?? ownOrders.err));
  const otherPets = await as('authenticated', CUST2, `select count(*)::int n from customer_pets`);
  check('pelanggan lain tidak melihat anabul Rina', otherPets.ok && otherPets.rows[0].n === 0, JSON.stringify(otherPets));

  // Anabul yang sudah punya tag QR tidak boleh dihapus pemiliknya (tag mungkin sudah tercetak).
  const linked = (await q(`insert into customer_pets (customer_id, pet_name, pet_type) values ($1, 'Momo', 'cat') returning id`, [rinaId]))[0].id;
  const feat = await as('authenticated', MASTER, `select pet_set_feature(p_pet_id=>$1, p_link_type=>'lost_found', p_active=>true)`, [linked], true);
  check('seed tag QR untuk anabul', feat.ok, feat.err);
  const delLinked = await as('authenticated', CUST, `delete from customer_pets where id=$1`, [linked]);
  check('pemilik tidak bisa menghapus anabul yang sudah punya tag QR', !delLinked.ok || delLinked.n === 0, delLinked.err);

  // Naik pangkat sendiri.
  const selfGrant = await as('authenticated', CUST, `insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [CUST]);
  check('pelanggan tidak bisa menjadikan dirinya admin', !selfGrant.ok || selfGrant.n === 0, selfGrant.err);
  const selfPerm = await as('authenticated', ZERO, `insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='staff_admin'`, [ZERO]);
  check('admin tanpa izin tidak bisa memberi izin ke role-nya', !selfPerm.ok || selfPerm.n === 0, selfPerm.err);
  const reactivate = await as('authenticated', DEAD, `update admin_user_roles set is_active=true where user_id=$1`, [DEAD]);
  check('admin nonaktif tidak bisa mengaktifkan dirinya', !reactivate.ok || reactivate.n === 0, reactivate.err);
  const profRole = await as('authenticated', CUST, `update profiles set role='admin' where id=$1`, [CUST]);
  check('pelanggan tidak bisa mengubah role di profil', !profRole.ok || profRole.n === 0, profRole.err);

  // ================= D. Perbaikan temuan Fase 12 (migrasi 1600) =================
  // T2: batas laju keranjang tamu.
  const hit = (k) => as('service_role', null, `select guest_rate_hit($1, 3, 600) r`, [k], true);
  const key = 'a'.repeat(64);
  const hits = [];
  for (let i = 0; i < 4; i++) hits.push((await hit(key)).rows?.[0]?.r);
  check('T2 batas per kunci: 3 boleh, ke-4 ditolak', hits.join() === 'true,true,true,false', JSON.stringify(hits));
  check('T2 kunci lain tidak terpengaruh', (await hit('b'.repeat(64))).rows?.[0]?.r === true);
  for (const [label, role, uid] of ROLES) {
    const r = await as(role, uid, `select guest_rate_hit($1, 3, 600)`, ['c'.repeat(64)]);
    check(`T2 ${label} tidak bisa memanggil guest_rate_hit`, !r.ok);
  }
  await q(`insert into store_visitors (visitor_token_hash, expires_at) select md5(g::text)||md5((g+1)::text), now()+interval '30 days' from generate_series(1,300) g`);
  const flood = await as('service_role', null, `select guest_cart_add(null, $1, $2, null, 1)`, ['d'.repeat(64), prod.id]);
  check('T2 batas total tamu baru per 10 menit', !flood.ok && flood.code === 'CT429', flood.err ?? 'berhasil (SALAH)');
  await q(`delete from store_visitors where first_seen_at > now() - interval '1 hour'`);
  const normal = await as('service_role', null, `select guest_cart_add(null, $1, $2, null, 1)`, ['e'.repeat(64), prod.id]);
  check('T2 tamu baru tetap bisa saat tidak ramai', normal.ok, normal.err);

  // T3: audit untuk pelanggan, pengiriman, produk, kategori.
  const audits = async (action) => Number((await q(`select count(*) n from admin_audit_logs where action=$1`, [action]))[0].n);
  const before = async (a) => audits(a);
  let n0 = await before('customer.updated');
  let r3 = await as('authenticated', MASTER, `update customers set city='Depok' where name='Budi'`, [], true);
  check('T3 admin mengubah pelanggan tercatat', r3.ok && (await audits('customer.updated')) === n0 + 1, r3.err);
  n0 = await audits('customer.updated');
  r3 = await as('authenticated', CUST, `select save_my_profile('Rina Wati','081277776666','Jl. Rahasia 10','DKI Jakarta','Jakarta')`, [], true);
  check('T3 pelanggan mengubah profil sendiri tidak masuk audit admin', r3.ok && (await audits('customer.updated')) === n0, r3.err);
  n0 = await audits('product.updated');
  // Stok hanya berubah lewat RPC (tanpa hak kolom langsung); tiru perubahan dari dalam RPC oleh admin.
  r3 = await as('postgres', MASTER, `update products set stock_quantity = stock_quantity + 1, updated_at = now() where id=$1`, [prod.id], true);
  check('T3 perubahan stok saja tidak dobel tercatat', r3.ok && (await audits('product.updated')) === n0, r3.err);
  r3 = await as('authenticated', MASTER, `update products set name='Nametag Baru' where id=$1`, [prod.id], true);
  check('T3 ubah nama produk tercatat', r3.ok && (await audits('product.updated')) === n0 + 1, r3.err);
  n0 = await audits('category.created');
  r3 = await as('authenticated', MASTER, `insert into categories (name, slug) values ('Baru','baru')`, [], true);
  check('T3 tambah kategori tercatat', r3.ok && (await audits('category.created')) === n0 + 1, r3.err);
  n0 = await audits('shipping_method.created');
  r3 = await as('authenticated', MASTER, `insert into shipping_methods (name,courier_code,service_code) values ('SiCepat','sicepat','REG')`, [], true);
  check('T3 tambah metode kirim tercatat', r3.ok && (await audits('shipping_method.created')) === n0 + 1, r3.err);
  const sm = (await q(`select id from shipping_methods where courier_code='sicepat'`))[0].id;
  n0 = await audits('shipping_rate.created');
  r3 = await as('authenticated', MASTER, `insert into shipping_method_rates (shipping_method_id,province_code,province_name,service_code,base_fee,additional_fee_per_kg) values ($1,'32','Jawa Barat','REG',12000,9000)`, [sm], true);
  check('T3 tambah tarif tercatat', r3.ok && (await audits('shipping_rate.created')) === n0 + 1, r3.err);

  // T4: kolom pengaturan internal tidak terbaca publik.
  for (const [label, role, uid] of ROLES) {
    const pub = await as(role, uid, `select store_name, bank_account_number from store_settings`);
    check(`T4 ${label} tetap bisa membaca info toko`, pub.ok && pub.rows.length === 1, pub.err);
    const priv = await as(role, uid, `select discount_approval_percent from store_settings`);
    check(`T4 ${label} tidak bisa membaca batas diskon`, !priv.ok, 'terbaca');
    const priv2 = await as(role, uid, `select updated_by from store_settings`);
    check(`T4 ${label} tidak bisa membaca updated_by`, !priv2.ok, 'terbaca');
    const rpcRow = await as(role, uid, `select * from admin_store_settings()`);
    check(`T4 ${label} tidak bisa memakai admin_store_settings`, !rpcRow.ok || rpcRow.rows.length === 0, JSON.stringify(rpcRow.rows));
  }
  const full = await as('authenticated', MASTER, `select * from admin_store_settings()`);
  check('T4 admin membaca semua pengaturan lewat admin_store_settings', full.ok && full.rows.length === 1 && 'discount_approval_percent' in full.rows[0] && 'store_name' in full.rows[0], full.err);
  const upd = await as('authenticated', MASTER, `update store_settings set discount_approval_percent = 25 where id = 1`);
  check('T4 admin tetap bisa mengubah batas diskon', upd.ok && upd.n === 1, upd.err);

  // ================= C. Panggil setiap RPC =================
  // Argumen NULL untuk semua parameter. Hasil: ditolak (izin/login), error lain (perlu tinjau), atau BERHASIL.
  const denyMsg = /(izin|permission|akses|login|masuk|admin|42501|not allowed|forbidden|tidak berhak|tidak punya)/i;
  for (const f of funcs.filter((x) => x.ret !== 'trigger' && (x.anon_x || x.auth_x))) {
    const tag = `${f.name}(${f.args})`;
    const nulls = Array.from({ length: f.nargs }, () => 'null').join(',');
    report.functions[tag].calls = {};
    for (const [label, role, uid] of ROLES) {
      if (role === 'anon' && !f.anon_x) { report.functions[tag].calls[label] = 'tanpa EXECUTE'; continue; }
      const r = await as(role, uid, `select public."${f.name}"(${nulls})`);
      const outcome = r.ok ? 'BERHASIL' : r.code === '42501' || denyMsg.test(r.err) ? 'ditolak' : `error: ${r.err}`;
      report.functions[tag].calls[label] = outcome;
    }
  }
} catch (e) {
  failed++;
  console.log('ERROR', e.message);
} finally {
  if (OUT) writeFileSync(OUT, JSON.stringify(report, null, 1));
  await pool.end();
  await server.stop();
  console.log(`\n${passed} lulus, ${failed} gagal`);
  process.exit(failed ? 1 : 0);
}
