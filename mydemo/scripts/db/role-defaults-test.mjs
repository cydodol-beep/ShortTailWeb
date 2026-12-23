// Uji migrasi 1700: izin Hapus pesanan terpisah (orders.delete) dan izin bawaan per role.
// Cara pakai sama dengan orders-test.mjs: node role-defaults-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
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
const port = 55452;
const server = new EmbeddedPostgres({
  databaseDir: join(mkdtempSync(join(tmpdir(), 'st-pg-')), 'data'),
  user: 'postgres', password: 'x', port, persistent: false,
  initdbFlags: ['--encoding=UTF8', '--locale=C'], onLog() {}, onError() {},
});
await server.initialise();
await server.start();
const pool = new pg.Pool({ host: '127.0.0.1', port, user: 'postgres', password: 'x', database: 'postgres', max: 10 });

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
  const run = async (f) => pool.query(readFileSync(join(dir, f), 'utf8'));
  const last = files.findIndex((f) => f.includes('admin_users'));
  for (const f of files.slice(0, last)) await run(f);
  const user = async (e, n = null) => (await q(`insert into auth.users (email, raw_user_meta_data) values ($1, jsonb_build_object('full_name', $2::text)) returning id`, [e, n]))[0].id;
  const BOSS = await user('boss@x', 'Bos');
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [BOSS]);
  for (const f of files.slice(last)) await run(f);

  async function as(role, user, sql, params = []) {
    const c = await pool.connect();
    try {
      await c.query('begin');
      await c.query(`select set_config('request.jwt.claim.sub', $1, true)`, [user ?? '']);
      await c.query(`set local role ${role}`);
      const res = await c.query(sql, params);
      await c.query('commit');
      return { ok: true, rows: res.rows, n: res.rowCount, r: res.rows[0]?.r };
    } catch (e) {
      await c.query('rollback');
      return { ok: false, err: e.message, code: e.code };
    } finally {
      c.release();
    }
  }
  const me = (u, sql, p) => as('authenticated', u, sql, p);
  const perms = async (code) => (await q(`select p.code from admin_role_permissions g join admin_roles r on r.id=g.role_id join admin_permissions p on p.id=g.permission_id where r.code=$1 order by 1`, [code])).map((x) => x.code);
  const [A, B, CUST, SUP] = [await user('a@x', 'Ani'), await user('b@x'), await user('pelanggan@x'), await user('sup@x', 'Sinta')];
  const denied = (r) => !r.ok && r.code === '42501';

  const KASIR = ['categories.view', 'customers.create', 'customers.update', 'customers.view', 'inventory.view', 'orders.cancel', 'orders.create',
    'orders.update_status', 'orders.view', 'pos.access', 'pos.apply_discount', 'pos.checkout', 'products.view', 'shipping.view'];
  const ANABUL = ['customers.view', 'pets.create', 'pets.manage_links', 'pets.update', 'pets.view'];
  const STAFF_ADMIN = ['categories.manage', 'categories.view', 'customers.create', 'customers.delete', 'customers.update', 'customers.view',
    'inventory.adjust_stock', 'inventory.update_stock', 'inventory.view', 'orders.view', 'products.create', 'products.delete', 'products.update',
    'products.update_price', 'products.view', 'shipping.view'];
  const defaults = async (code) => (await q(`select p.code from admin_role_default_permissions d join admin_roles r on r.id=d.role_id join admin_permissions p on p.id=d.permission_id where r.code=$1 order by 1`, [code])).map((x) => x.code);
  const same = (a, b) => a.join() === b.join();

  // --- izin Hapus terpisah ---
  const del = (await q(`select description from admin_permissions where code='orders.delete'`))[0];
  check('orders.delete ada dan sensitif', del?.description.includes('(sensitif)'), del?.description);
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $2 from admin_roles where code='staff_cashier'`, [A, BOSS]);
  const DEL = `select delete_order('00000000-0000-0000-0000-000000000000', false, 'uji hapus')`;
  check('kasir dengan orders.cancel tidak bisa menghapus', denied(await me(A, DEL)));
  check('kasir tetap bisa membatalkan', (await me(A, `select has_admin_permission('orders.cancel') r`)).r === true);
  await q(`insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='staff_cashier' and p.code='orders.delete'`, [BOSS]);
  check('dengan orders.delete lolos pemeriksaan izin', (await me(A, DEL)).code === '22023');
  await q(`delete from admin_role_permissions where permission_id=(select id from admin_permissions where code='orders.delete')`);

  // --- daftar bawaan ---
  check('bawaan staff kasir', same(await defaults('staff_cashier'), KASIR), await defaults('staff_cashier'));
  check('bawaan staff anabul', same(await defaults('staff_pets'), ANABUL), await defaults('staff_pets'));
  check('bawaan staff admin', same(await defaults('staff_admin'), STAFF_ADMIN), await defaults('staff_admin'));
  const sup = await defaults('supervisor_admin');
  const sensitive = (await q(`select code from admin_permissions where description like '%(sensitif)%'`)).map((x) => x.code);
  check('supervisor: hanya izin sensitif persetujuan diskon', sup.filter((c) => sensitive.includes(c)).join() === 'orders.approve_discount', sup);
  check('supervisor: kelola operasional', ['pos.checkout', 'orders.cancel', 'products.delete', 'pets.update', 'resellers.manage', 'store_settings.update', 'shipping.manage'].every((c) => sup.includes(c)), sup);
  check('supervisor: admin & audit hanya lihat', sup.filter((c) => /^(admin_|audit_logs)/.test(c)).join() === 'admin_permissions.view,admin_roles.view,admin_users.view,audit_logs.view', sup);
  check('master tidak punya daftar bawaan', (await defaults('master_admin')).length === 0);

  // --- role yang belum pernah diubah Master ikut bawaan ---
  check('kasir ikut bawaan baru', same(await perms('staff_cashier'), KASIR), await perms('staff_cashier'));
  check('supervisor terisi', same(await perms('supervisor_admin'), sup));
  check('staff admin terisi', same(await perms('staff_admin'), STAFF_ADMIN));
  check('admin baru di kasir langsung bisa lihat stok, tidak bisa hapus', (await me(A, `select has_admin_permission('inventory.view') r`)).r === true && (await me(A, `select has_admin_permission('orders.delete') r`)).r === false);

  // --- tombol Pakai bawaan ---
  const APPLY = (role) => `select admin_apply_role_defaults('${role}')`;
  await me(BOSS, `select admin_set_role_permission('staff_cashier','orders.cancel',false)`);
  await me(BOSS, `select admin_set_role_permission('staff_cashier','orders.refund',true)`);
  for (const f of files) await run(f);
  check('jalankan ulang tidak menimpa role yang sudah diubah', (await perms('staff_cashier')).includes('orders.refund') && !(await perms('staff_cashier')).includes('orders.cancel'));
  const logsBefore = Number((await q('select count(*) n from admin_permission_change_logs'))[0].n);
  const r = await me(BOSS, APPLY('staff_cashier'));
  check('master memakai bawaan', r.ok && same(await perms('staff_cashier'), KASIR), r.err ?? (await perms('staff_cashier')));
  check('setiap perubahan tercatat', Number((await q('select count(*) n from admin_permission_change_logs'))[0].n) - logsBefore === 2);
  check('audit mencatat pemakaian bawaan', (await q(`select 1 from admin_audit_logs where action='permission.defaults_applied' and actor_user_id=$1`, [BOSS])).length === 1);
  check('pakai bawaan dua kali tidak menambah catatan izin', (await me(BOSS, APPLY('staff_cashier'))).ok && Number((await q('select count(*) n from admin_permission_change_logs'))[0].n) - logsBefore === 2);
  check('role master ditolak', denied(await me(BOSS, APPLY('master_admin'))));
  check('role tidak dikenal ditolak', (await me(BOSS, APPLY('owner'))).code === '22023');
  check('kasir tidak bisa memakai bawaan', denied(await me(A, APPLY('staff_cashier'))));
  check('pelanggan tidak bisa memakai bawaan', denied(await me(CUST, APPLY('staff_pets'))));
  check('anon tidak bisa memakai bawaan', denied(await as('anon', null, APPLY('staff_pets'))));
  check('tabel bawaan tertutup untuk browser', denied(await me(CUST, 'select * from admin_role_default_permissions')));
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
