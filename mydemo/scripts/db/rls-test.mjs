// Uji draf migrasi di Postgres (pglite). Butuh: npm i -D @electric-sql/pglite. Jalankan: node scripts/db/rls-test.mjs
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const MIG = new URL('../../supabase/migrations/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = [
  '20261221000100_rbac_profiles.sql',
  '20261221000150_base_catalog_customers.sql',
  '20261221000200_customers_auth_link.sql',
  '20261221000300_visitors_and_cart.sql',
];

const db = new PGlite();
const results = [];
const check = (name, ok, detail = '') => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + String(detail).slice(0, 240) + ']' : ''}`);
};

async function tryq(sql, params) {
  try { return { ok: true, rows: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, err: e.message }; }
}

// --- stub lingkungan Supabase ---
await db.exec(`
  create schema auth;
  create table auth.users (
    id uuid primary key default gen_random_uuid(),
    email text,
    raw_user_meta_data jsonb default '{}'::jsonb
  );
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
  $$;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);

// --- 1. migrasi dijalankan dua kali: harus idempotent ---
for (const pass of [1, 2]) {
  for (const f of files) {
    try {
      await db.exec(readFileSync(MIG + f, 'utf8'));
      check(`pass ${pass} ${f}`, true);
    } catch (e) {
      check(`pass ${pass} ${f}`, false, e.message);
    }
  }
}

// --- 2. seed role dan permission ---
const roles = await tryq('select count(*)::int as n from public.admin_roles');
check('3 role tetap ter-seed', roles.rows?.[0]?.n === 3, JSON.stringify(roles.rows));
const perms = await tryq('select count(*)::int as n from public.admin_permissions');
check('katalog permission 47 entri', perms.rows?.[0]?.n === 47, JSON.stringify(perms.rows));
const reseed = await tryq(`insert into public.admin_permissions (code,module,action,description) values ('x.y','x','y','z') on conflict (code) do nothing returning 1`);
check('seed bisa diulang tanpa duplikat', reseed.ok);

// --- 3. trigger profil: pengguna baru = customer, metadata role diabaikan ---
const u1 = (await db.query(`insert into auth.users (email, raw_user_meta_data) values ('c@x.id', '{"role":"owner","full_name":"Budi"}') returning id`)).rows[0].id;
const u2 = (await db.query(`insert into auth.users (email) values ('m@x.id') returning id`)).rows[0].id;
const u3 = (await db.query(`insert into auth.users (email) values ('s@x.id') returning id`)).rows[0].id;
const prof = await tryq('select role, display_name from public.profiles where id = $1', [u1]);
check('trigger membuat profil customer, metadata role diabaikan', prof.rows?.[0]?.role === 'customer', JSON.stringify(prof.rows));

// --- 4. bootstrap master admin (sebagai superuser, di luar jalur klien) ---
const masterRole = (await db.query(`select id from public.admin_roles where code='master_admin'`)).rows[0].id;
const staffRole = (await db.query(`select id from public.admin_roles where code='staff_admin'`)).rows[0].id;
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [u2, masterRole]);
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [u3, staffRole]);
const pid = (await db.query(`select id from public.admin_permissions where code='products.view'`)).rows[0].id;
await db.query(`insert into public.admin_role_permissions (role_id, permission_id, granted_by) values ($1,$2,$3)`, [staffRole, pid, u2]);

// Dua role aktif untuk satu user harus ditolak indeks unik.
const dup = await tryq(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [u3, masterRole]);
check('satu user tidak boleh punya dua role admin aktif', !dup.ok, dup.ok ? 'insert berhasil (SALAH)' : '');

// --- helper: jalankan query sebagai role & sub tertentu ---
async function asUser(sub, sql, params = [], role = 'authenticated') {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub ?? '']);
  await db.exec(`set role ${role}`);
  const r = await tryq(sql, params);
  await db.exec('reset role');
  return r;
}

// --- 5. RLS: customer tidak bisa jadi admin lewat profil ---
const selfUpdateRole = await asUser(u1, `update public.profiles set role = 'owner' where id = $1`, [u1]);
check('customer tidak bisa mengubah role sendiri', !selfUpdateRole.ok, selfUpdateRole.ok ? 'update berhasil (SALAH)' : '');
const roleAfter = (await db.query('select role from public.profiles where id=$1', [u1])).rows[0].role;
check('role tetap customer di database', roleAfter === 'customer', roleAfter);

const ownProfile = await asUser(u1, `select role from public.profiles where id = $1`, [u1]);
check('customer bisa membaca profil sendiri', ownProfile.ok && ownProfile.rows.length === 1);
const otherProfile = await asUser(u1, `select id from public.profiles where id = $1`, [u2]);
check('customer tidak bisa membaca profil orang lain', otherProfile.ok && otherProfile.rows.length === 0);

// --- 6. RLS RBAC: customer dan anon tidak melihat tabel admin ---
const custRoles = await asUser(u1, `select code from public.admin_roles`);
check('customer tidak bisa membaca admin_roles', custRoles.ok && custRoles.rows.length === 0, JSON.stringify(custRoles));
const anonRoles = await asUser('', `select code from public.admin_roles`, [], 'anon');
check('anon/tanpa sesi ditolak admin_roles', !anonRoles.ok || anonRoles.rows.length === 0, anonRoles.err ?? '');

// --- 7. Staff: punya products.view, tidak punya products.delete ---
const staffHasView = await asUser(u3, `select public.has_admin_permission('products.view') as ok`);
check('staff dengan grant products.view lolos', staffHasView.rows?.[0]?.ok === true, JSON.stringify(staffHasView));
const staffNoDelete = await asUser(u3, `select public.has_admin_permission('products.delete') as ok`);
check('staff tanpa grant products.delete ditolak (default deny)', staffNoDelete.rows?.[0]?.ok === false, JSON.stringify(staffNoDelete));

// --- 8. Master: semua permission ---
const masterAny = await asUser(u2, `select public.has_admin_permission('reports.export') as ok`);
check('master_admin lolos permission apa pun', masterAny.rows?.[0]?.ok === true);

// --- 9. Nonaktifkan admin: kehilangan akses walau sesi masih ada ---
await db.query(`update public.admin_user_roles set is_active=false where user_id=$1`, [u3]);
const deact = await asUser(u3, `select public.has_admin_permission('products.view') as ok`);
check('admin nonaktif kehilangan akses backend', deact.rows?.[0]?.ok === false, JSON.stringify(deact));

// --- 10. Tabel RBAC tidak bisa ditulis langsung oleh authenticated ---
const directWrite = await asUser(u2, `insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [u1, staffRole]);
check('authenticated tidak bisa INSERT admin_user_roles langsung', !directWrite.ok, directWrite.ok ? 'insert berhasil (SALAH)' : '');
const directGrant = await asUser(u2, `insert into public.admin_role_permissions (role_id, permission_id, granted_by) values ($1,$2,$3)`, [staffRole, pid, u2]);
check('authenticated tidak bisa INSERT admin_role_permissions langsung', !directGrant.ok);

// --- 11. Keranjang: customer hanya melihat keranjang miliknya, anon tidak melihat apa pun ---
const cust = (await db.query(`insert into public.customers (name, phone, auth_user_id) values ('Budi','6281234567890',null) returning id`)).rows[0]?.id;
await db.query(`update public.customers set auth_user_id=$1 where id=$2`, [u1, cust]);
await db.query(`insert into public.shopping_carts (customer_id, cart_status) values ($1,'active')`, [cust]);
await db.query(`insert into public.shopping_carts (auth_user_id, cart_status) values ($1,'active')`, [u2]);
const c1 = await asUser(u1, `select count(*)::int as n from public.shopping_carts`);
check('customer hanya melihat 1 keranjang miliknya', c1.rows?.[0]?.n === 1, JSON.stringify(c1));
const anonCart = await asUser('', `select count(*)::int as n from public.shopping_carts`, [], 'anon');
check('anon tidak bisa membaca keranjang', !anonCart.ok, anonCart.ok ? `rows=${anonCart.rows[0].n} (SALAH)` : anonCart.err);

// --- 12. Batasan keranjang ---
const prod = (await db.query(`insert into public.products (name) values ('uji') returning id`)).rows[0].id;
const cart = (await db.query(`select id from public.shopping_carts where auth_user_id=$1`, [u2])).rows[0].id;
await db.query(`insert into public.shopping_cart_items (cart_id, product_id, variant_id, quantity) values ($1,$2,null,1)`, [cart, prod]);
const dupLine = await tryq(`insert into public.shopping_cart_items (cart_id, product_id, variant_id, quantity) values ($1,$2,null,2)`, [cart, prod]);
check('baris keranjang duplikat dengan variant NULL ditolak', !dupLine.ok, dupLine.ok ? 'berhasil (SALAH)' : '');
const zeroQty = await tryq(`insert into public.shopping_cart_items (cart_id, product_id, quantity) values ($1,$2,0)`, [cart, prod]);
check('quantity 0 ditolak', !zeroQty.ok);
const secondActive = await tryq(`insert into public.shopping_carts (auth_user_id, cart_status) values ($1,'active')`, [u2]);
check('satu auth user tidak boleh punya dua cart aktif', !secondActive.ok, secondActive.ok ? 'berhasil (SALAH)' : '');
const v = (await db.query(`insert into public.store_visitors (visitor_token_hash, expires_at) values ('h1', now() + interval '30 days') returning id`)).rows[0].id;
await db.query(`insert into public.shopping_carts (visitor_id, cart_status) values ($1,'active')`, [v]);
const visitorDup = await tryq(`insert into public.shopping_carts (visitor_id, cart_status) values ($1,'active')`, [v]);
check('satu visitor tidak boleh punya dua cart aktif', !visitorDup.ok);
const visitorAnon = await asUser('', `select count(*)::int as n from public.store_visitors`, [], 'anon');
check('anon tidak bisa membaca store_visitors', !visitorAnon.ok || visitorAnon.rows.length === 0, visitorAnon.err ?? '');

// --- 13. Phone format ---
const badPhone = await tryq(`update public.customers set phone_normalized='08123' where id=$1`, [cust]);
check('phone_normalized non-628 ditolak', !badPhone.ok);
const goodPhone = await tryq(`update public.customers set phone_normalized='6281234567890' where id=$1`, [cust]);
check('phone_normalized 628 diterima', goodPhone.ok, goodPhone.err ?? '');

// --- 14. Tidak ada kolom JSON/JSONB di tabel aplikasi ---
const jsonCols = await tryq(`
  select table_name, column_name from information_schema.columns
  where table_schema='public' and data_type in ('json','jsonb')`);
check('tidak ada kolom JSON/JSONB di public', jsonCols.rows.length === 0, JSON.stringify(jsonCols.rows));

// --- ringkasan ---
const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? 'PASS' : 'FAIL'}  ${r.name}${r.detail ? '  [' + r.detail + ']' : ''}`);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
