// Uji migrasi 1400: pengelolaan admin khusus Master Admin, role Staff Kasir dan Staff Anabul.
// Cara pakai sama dengan orders-test.mjs: node admin-users-test.mjs <folder mydemo>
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
const port = 55441;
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

  // --- role baru dan izin awal ---
  check('role lengkap', (await q('select name from admin_roles order by 1')).map((r) => r.name).join() === 'Master Admin,Staff Admin,Staff Anabul,Staff Kasir,Supervisor');
  // Isi bawaan lengkap diuji di role-defaults-test.mjs (migrasi 1700).
  check('izin awal kasir', (await perms('staff_cashier')).length === 14 && (await perms('staff_cashier')).includes('pos.checkout'), await perms('staff_cashier'));
  check('izin awal anabul', (await perms('staff_pets')).join() === 'customers.view,pets.create,pets.manage_links,pets.update,pets.view');
  check('izin awal tanpa izin sensitif', !(await perms('staff_cashier')).some((c) => /refund|approve/.test(c)));

  // --- tugaskan ---
  let r = await me(BOSS, `select admin_assign_role($1,'staff_cashier')`, [A]);
  check('master menambah staff kasir', r.ok, r.err);
  check('kasir bisa kasir, tidak bisa anabul', (await me(A, `select has_admin_permission('pos.checkout') r`)).r === true && (await me(A, `select has_admin_permission('pets.view') r`)).r === false);
  await me(BOSS, `select admin_assign_role($1,'supervisor_admin')`, [SUP]);
  // Supervisor diberi semua izin: tetap tidak boleh mengelola admin.
  await q(`insert into admin_role_permissions (role_id, permission_id, granted_by) select r.id, p.id, $1 from admin_roles r, admin_permissions p where r.code='supervisor_admin' on conflict do nothing`, [BOSS]);
  for (const [n, sql, p] of [
    ['menambah', `select admin_assign_role($1,'staff_admin')`, [B]],
    ['mengubah role', `select admin_assign_role($1,'staff_admin')`, [A]],
    ['menonaktifkan', `select admin_set_active($1,false)`, [A]],
    ['menghapus', `select admin_remove($1)`, [A]],
    ['mengganti nama', `select admin_set_name($1,'Nama Lain')`, [A]],
    ['mencari akun', `select * from admin_find_account($1)`, ['a@x']],
    ['menulis log', `select admin_log_account($1,'admin.invited')`, [A]],
  ]) {
    for (const [who, u] of [['supervisor berizin penuh', SUP], ['pelanggan', CUST], ['kasir sendiri', A]]) check(`${who} tidak bisa ${n}`, denied(await me(u, sql, p)));
    check(`anon tidak bisa ${n}`, denied(await as('anon', null, sql, p)));
  }
  check('supervisor boleh melihat daftar', (await me(SUP, 'select * from admin_accounts()')).n === 3);
  check('pelanggan tidak boleh melihat daftar', denied(await me(CUST, 'select * from admin_accounts()')));
  check('fungsi penjaga tertutup', denied(await me(BOSS, 'select admin_require_master(null)')));

  // --- perlindungan master ---
  check('tidak bisa memberi role master', (await me(BOSS, `select admin_assign_role($1,'master_admin')`, [B])).code === '22023');
  check('tidak bisa mengubah diri sendiri', denied(await me(BOSS, `select admin_remove($1)`, [BOSS])) && denied(await me(BOSS, `select admin_assign_role($1,'staff_admin')`, [BOSS])));
  const BOSS2 = await user('boss2@x');
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code='master_admin'`, [BOSS2]);
  check('master lain terlindungi', denied(await me(BOSS, `select admin_remove($1)`, [BOSS2])) && denied(await me(BOSS, `select admin_set_active($1,false)`, [BOSS2])));
  check('role tidak dikenal ditolak', (await me(BOSS, `select admin_assign_role($1,'owner')`, [B])).code === '22023');

  // --- ganti role, nonaktif, aktif lagi ---
  await me(BOSS, `select admin_assign_role($1,'staff_pets')`, [A]);
  check('ganti role: tetap satu baris', (await q('select 1 from admin_user_roles where user_id=$1', [A])).length === 1);
  await me(BOSS, `select admin_set_active($1,false)`, [A]);
  check('nonaktif: langsung kehilangan akses', (await me(A, 'select is_active_admin() r')).r === false);
  await me(BOSS, `select admin_assign_role($1,'staff_cashier')`, [A]);
  check('ganti role saat nonaktif tetap nonaktif', (await me(A, 'select is_active_admin() r')).r === false);
  // Data lama: beberapa baris riwayat per orang. Dulu mengaktifkan kembali gagal karena indeks unik.
  await q(`insert into admin_user_roles (user_id, role_id, assigned_by, is_active, assigned_at) select $1, id, $2, false, now() - interval '9 days' from admin_roles where code='staff_admin'`, [A, BOSS]);
  r = await me(BOSS, `select admin_set_active($1,true)`, [A]);
  check('aktif lagi walau ada riwayat', r.ok && (await me(A, `select has_admin_permission('pos.checkout') r`)).r === true, r.err);
  const list = (await me(BOSS, 'select * from admin_accounts()')).rows;
  check('daftar satu baris per orang', list.filter((x) => x.user_id === A).length === 1 && list.find((x) => x.user_id === A).role_code === 'staff_cashier' && list.find((x) => x.user_id === A).name === 'Ani');

  // --- nama, cari, log ---
  check('ganti nama', (await me(BOSS, `select admin_set_name($1,'  Ani Baru ')`, [A])).ok && (await q('select display_name n from profiles where id=$1', [A]))[0].n === 'Ani Baru');
  check('nama kosong ditolak', (await me(BOSS, `select admin_set_name($1,' ')`, [A])).code === '22023');
  check('tidak bisa mengganti nama pelanggan', (await me(BOSS, `select admin_set_name($1,'Xyz')`, [CUST])).code === '22023');
  check('cari akun', (await me(BOSS, `select * from admin_find_account(' A@X ')`)).rows[0]?.is_admin === true && (await me(BOSS, `select * from admin_find_account('pelanggan@x')`)).rows[0]?.is_admin === false && (await me(BOSS, `select * from admin_find_account('kosong@x')`)).n === 0);
  check('log hanya tindakan yang dikenal', (await me(BOSS, `select admin_log_account($1,'bebas')`, [A])).code === '22023' && (await me(BOSS, `select admin_log_account($1,'admin.invited')`, [A])).ok);

  // --- hapus ---
  check('hapus dari daftar', (await me(BOSS, `select admin_remove($1)`, [A])).ok && (await me(A, 'select is_active_admin() r')).r === false);
  check('akun login tidak ikut terhapus', (await q('select 1 from auth.users where id=$1', [A])).length === 1);
  check('hapus dua kali ditolak', (await me(BOSS, `select admin_remove($1)`, [A])).code === '22023');
  check('ditambahkan lagi langsung aktif', (await me(BOSS, `select admin_assign_role($1,'staff_admin')`, [A])).ok && (await me(A, 'select is_active_admin() r')).r === true);
  const acts = (await q('select distinct action a from admin_audit_logs where actor_user_id=$1', [BOSS])).map((x) => x.a);
  check('semua tindakan tercatat', ['admin.role_assigned', 'admin.deactivated', 'admin.reactivated', 'admin.renamed', 'admin.removed', 'admin.invited'].every((x) => acts.includes(x)), acts);

  // --- matriks untuk role baru, dan menjalankan ulang migrasi ---
  check('matriks menerima role baru', (await me(BOSS, `select admin_set_role_permission('staff_cashier','pos.apply_discount',false)`)).ok);
  check('matriks menolak master', denied(await me(BOSS, `select admin_set_role_permission('master_admin','pos.access',false)`)));
  for (const f of files) await run(f);
  check('jalankan ulang tidak mengembalikan izin yang dicabut', (await perms('staff_cashier')).length === 13);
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
