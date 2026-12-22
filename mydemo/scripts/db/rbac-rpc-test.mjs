// Uji RPC RBAC. Butuh: npm i -D @electric-sql/pglite. Jalankan: node scripts/db/rbac-rpc-test.mjs
// Uji RPC RBAC (migrasi 400) di pglite. Stub Supabase sama seperti rls-test.
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';

const MIG = new URL('../../supabase/migrations/', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
const files = [
  '20261221000100_rbac_profiles.sql',
  '20261221000150_base_catalog_customers.sql',
  '20261221000200_customers_auth_link.sql',
  '20261221000300_visitors_and_cart.sql',
  '20261221000400_admin_rbac_rpcs.sql',
  '20261221000410_hardening_grants.sql',
  '20261221000420_profiles_self_update.sql',
  '20261221000430_profiles_revoke_updated_at.sql',
  '20261221000440_admin_list_admins.sql',
];
const db = new PGlite();
let failed = 0;
const check = (name, ok, detail = '') => {
  if (!ok) failed++;
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? '  [' + String(detail).slice(0, 220) + ']' : ''}`);
};

await db.exec(`
  create schema auth;
  create table auth.users (id uuid primary key default gen_random_uuid(), email text, raw_user_meta_data jsonb default '{}'::jsonb);
  create or replace function auth.uid() returns uuid language sql stable as $$
    select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  do $$ begin create role anon nologin; exception when duplicate_object then null; end $$;
  do $$ begin create role authenticated nologin; exception when duplicate_object then null; end $$;
  grant usage on schema public, auth to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
for (const f of files) await db.exec(readFileSync(MIG + f, 'utf8'));
// jalankan ulang untuk idempotensi
for (const f of files) await db.exec(readFileSync(MIG + f, 'utf8'));
check('semua migrasi (2x) berjalan', true);

const mk = async (email) => (await db.query(`insert into auth.users (email) values ($1) returning id`, [email])).rows[0].id;
const master = await mk('master@x.id');
const sup = await mk('sup@x.id');
const staff = await mk('staff@x.id');
const cust = await mk('cust@x.id');
const master2 = await mk('master2@x.id');

const roleId = async (code) => (await db.query(`select id from public.admin_roles where code=$1`, [code])).rows[0].id;
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [master, await roleId('master_admin')]);
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$3)`, [sup, await roleId('supervisor_admin'), master]);
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$3)`, [staff, await roleId('staff_admin'), master]);

// Panggil fungsi sebagai pengguna tertentu (authenticated).
async function as(sub, sql, params = []) {
  await db.exec('reset role');
  await db.query(`select set_config('request.jwt.claim.sub', $1, false)`, [sub]);
  await db.exec('set role authenticated');
  try { return { ok: true, rows: (await db.query(sql, params)).rows }; }
  catch (e) { return { ok: false, err: e.message }; }
  finally { await db.exec('reset role'); }
}

// --- admin_my_permissions ---
const mp = await as(staff, `select permission_code from public.admin_my_permissions()`);
check('staff tanpa grant: daftar permission kosong', mp.ok && mp.rows.length === 0, JSON.stringify(mp));
const mpm = await as(master, `select count(*)::int as n from public.admin_my_permissions()`);
check('master: semua 47 permission', mpm.rows?.[0]?.n === 47, JSON.stringify(mpm));

// --- admin_set_role_permission ---
const grantBySupervisor = await as(sup, `select public.admin_set_role_permission('staff_admin','products.view', true)`);
check('supervisor tanpa admin_permissions.manage ditolak', !grantBySupervisor.ok, grantBySupervisor.ok ? 'berhasil (SALAH)' : '');
const grantMaster = await as(master, `select public.admin_set_role_permission('staff_admin','products.view', true)`);
check('master memberi grant products.view ke staff', grantMaster.ok, grantMaster.err ?? '');
const grantAgain = await as(master, `select public.admin_set_role_permission('staff_admin','products.view', true)`);
check('grant ulang tidak error (idempotent)', grantAgain.ok, grantAgain.err ?? '');
const staffNow = await as(staff, `select permission_code from public.admin_my_permissions()`);
check('staff sekarang punya products.view', staffNow.rows?.map((r) => r.permission_code).includes('products.view'), JSON.stringify(staffNow));
const protectedRole = await as(master, `select public.admin_set_role_permission('master_admin','products.view', false)`);
check('permission role master tidak bisa diubah', !protectedRole.ok, protectedRole.ok ? 'berhasil (SALAH)' : '');
const changeLog = await db.query(`select count(*)::int as n from public.admin_permission_change_logs`);
check('perubahan grant tercatat di change log', changeLog.rows[0].n >= 1, JSON.stringify(changeLog.rows));
const revoke = await as(master, `select public.admin_set_role_permission('staff_admin','products.view', false)`);
check('master mencabut grant', revoke.ok, revoke.err ?? '');

// --- admin_assign_role ---
const selfAssign = await as(master, `select public.admin_assign_role($1,'supervisor_admin')`, [master]);
check('tidak boleh mengubah role sendiri', !selfAssign.ok, selfAssign.ok ? 'berhasil (SALAH)' : '');
const assignMaster = await as(master, `select public.admin_assign_role($1,'master_admin')`, [cust]);
check('tidak boleh menetapkan master_admin lewat fungsi', !assignMaster.ok, assignMaster.ok ? 'berhasil (SALAH)' : '');
const assignBySup = await as(sup, `select public.admin_assign_role($1,'staff_admin')`, [cust]);
check('supervisor tanpa admin_roles.assign ditolak', !assignBySup.ok, assignBySup.ok ? 'berhasil (SALAH)' : '');
const assign = await as(master, `select public.admin_assign_role($1,'staff_admin')`, [cust]);
check('master menetapkan staff_admin ke customer', assign.ok, assign.err ?? '');
const activeRoles = await db.query(`select count(*)::int as n from public.admin_user_roles where user_id=$1 and is_active`, [cust]);
check('user hanya punya satu role aktif', activeRoles.rows[0].n === 1, JSON.stringify(activeRoles.rows));
const assignAgain = await as(master, `select public.admin_assign_role($1,'supervisor_admin')`, [cust]);
check('ganti role menonaktifkan penugasan lama', assignAgain.ok, assignAgain.err ?? '');
const activeAfter = await db.query(`select r.code from public.admin_user_roles ur join public.admin_roles r on r.id=ur.role_id where ur.user_id=$1 and ur.is_active`, [cust]);
check('role aktif sekarang supervisor_admin', activeAfter.rows[0]?.code === 'supervisor_admin', JSON.stringify(activeAfter.rows));

// --- admin_set_active ---
const selfDeact = await as(master, `select public.admin_set_active($1,false)`, [master]);
check('tidak boleh menonaktifkan diri sendiri', !selfDeact.ok);
const deactLastMaster = await as(master2, `select 1`); // placeholder untuk kejelasan
const deactStaffBySup = await as(sup, `select public.admin_set_active($1,false)`, [staff]);
check('supervisor tanpa admin_users.deactivate ditolak', !deactStaffBySup.ok);
const deactStaff = await as(master, `select public.admin_set_active($1,false)`, [staff]);
check('master menonaktifkan staff', deactStaff.ok, deactStaff.err ?? '');
const staffAfter = await as(staff, `select public.has_admin_permission('products.view') as ok`);
check('staff nonaktif kehilangan akses', staffAfter.rows?.[0]?.ok === false, JSON.stringify(staffAfter));

// Master terakhir tidak boleh dinonaktifkan: master2 dibuat dulu lalu uji master (satu-satunya) dari sisi master2.
await db.query(`insert into public.admin_user_roles (user_id, role_id, assigned_by) values ($1,$2,$1)`, [master2, await roleId('master_admin')]);
const deactOne = await as(master2, `select public.admin_set_active($1,false)`, [master]);
check('menonaktifkan master ketika masih ada master lain: boleh', deactOne.ok, deactOne.err ?? '');
// Sekarang master2 adalah satu-satunya Master aktif. Supervisor diberi izin deactivate lalu mencoba menonaktifkannya.
await as(master2, `select public.admin_set_role_permission('supervisor_admin','admin_users.deactivate', true)`);
const lastMasterGuard = await as(sup, `select public.admin_set_active($1,false)`, [master2]);
check('Master Admin terakhir tidak bisa dinonaktifkan oleh siapa pun', !lastMasterGuard.ok, lastMasterGuard.ok ? 'berhasil (SALAH)' : lastMasterGuard.err);
const deactLast = await as(master2, `select public.admin_set_active($1,false)`, [master2]);
check('tidak boleh menonaktifkan diri sendiri (sebagai master terakhir)', !deactLast.ok);
const reactive = await as(master2, `select public.admin_set_active($1,true)`, [master]);
check('mengaktifkan kembali master', reactive.ok, reactive.err ?? '');

// --- audit log tercatat ---
const audit = await db.query(`select count(*)::int as n from public.admin_audit_logs`);
check('aksi sensitif tercatat di audit log', audit.rows[0].n >= 5, `rows=${audit.rows[0].n}`);

// --- akses langsung tetap ditolak ---
const directIns = await as(master, `insert into public.admin_role_permissions (role_id, permission_id, granted_by) values ($1, (select id from public.admin_permissions limit 1), $2)`, [await roleId('staff_admin'), master]);
check('INSERT langsung ke admin_role_permissions tetap ditolak', !directIns.ok);
const anonRpc = await (async () => { await db.exec('reset role'); await db.exec('set role anon'); try { await db.query(`select public.admin_my_permissions()`); return { ok: true }; } catch (e) { return { ok: false, err: e.message }; } finally { await db.exec('reset role'); } })();
check('anon tidak bisa memanggil RPC admin', !anonRpc.ok, anonRpc.err ?? '');

// --- admin_list_admins (Admin Management) ---
const listMaster = await as(master, `select email, role_code, is_active from public.admin_list_admins() order by email`);
check('master: daftar admin termasuk yang nonaktif', listMaster.ok && listMaster.rows.some((r) => r.is_active === false), JSON.stringify(listMaster).slice(0, 200));
const listSup = await as(sup, `select email from public.admin_list_admins()`);
check('supervisor tanpa admin_users.view ditolak', !listSup.ok, listSup.ok ? 'berhasil (SALAH)' : '');
const listAnon = await (async () => { await db.exec('reset role'); await db.exec('set role anon'); try { await db.query(`select * from public.admin_list_admins()`); return { ok: true }; } catch (e) { return { ok: false, err: e.message }; } finally { await db.exec('reset role'); } })();
check('anon tidak bisa memanggil admin_list_admins', !listAnon.ok, listAnon.err ?? '');

console.log(failed ? `\n${failed} gagal` : '\nSemua lulus');
process.exit(failed ? 1 : 0);
