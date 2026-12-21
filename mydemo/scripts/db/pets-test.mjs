// Uji Fase 10 (migrasi 1200): profil anabul, tautan permanen, halaman publik, izin.
// Cara pakai sama dengan orders-test.mjs: node pets-test.mjs <folder mydemo>
import EmbeddedPostgres from 'embedded-postgres';
import pg from 'pg';
import { randomUUID as uuid } from 'node:crypto';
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
const port = 55435;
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
  for (let i = 0; i < 2; i++) for (const f of files) await pool.query(readFileSync(join(dir, f), 'utf8'));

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
  const user = async (e) => (await q('insert into auth.users (email) values ($1) returning id', [e]))[0].id;
  const role = (u, code) => q('insert into admin_user_roles (user_id, role_id, assigned_by) select $1, id, $1 from admin_roles where code=$2', [u, code]);
  const [U, U2, BOSS, STAFF, NOPROFILE] = [await user('a@x'), await user('b@x'), await user('boss@x'), await user('staf@x'), await user('c@x')];
  await role(BOSS, 'master_admin');
  await role(STAFF, 'staff_admin');
  const cust = async (n, phone, u) => (await q(`insert into customers (name, phone, address, auth_user_id) values ($1,$2,'Jl. Rahasia 99',$3) returning id`, [n, phone, u]))[0].id;
  const [C, C2] = [await cust('Rina Pemilik', '081234567890', U), await cust('Budi', '081299998888', U2)];
  const add = (u, c, name = 'Mochi') => me(u, `insert into customer_pets (customer_id, pet_name, pet_type) values ($1,$2,'cat') returning id as r`, [c, name]);

  // --- profil -----------------------------------------------------------------------
  let r = await add(U, C);
  check('pelanggan menambah anabul', r.ok, r.err);
  const PET = r.r;
  const P2 = (await add(U2, C2, 'Bruno')).r;
  check('tidak bisa menambah untuk pelanggan lain', !(await add(U, C2)).ok);
  check('akun tanpa profil pelanggan ditolak', !(await add(NOPROFILE, C)).ok);
  check('jenis hewan divalidasi', (await me(U, `insert into customer_pets (customer_id, pet_name, pet_type) values ($1,'x','naga')`, [C])).code === '23514');
  check('hanya melihat anabul sendiri', (await me(U, 'select id from customer_pets')).rows.map((x) => x.id).join() === PET);
  check('tidak bisa mengubah anabul orang lain', (await me(U, `update customer_pets set pet_name='x' where id=$1`, [P2])).n === 0);
  for (const [col, val] of [['customer_id', C2], ['photo_storage_path', 'pet/x'], ['tag_number', 5]])
    check(`kolom ${col} terkunci`, !(await me(U, `update customer_pets set ${col}=$2 where id=$1`, [PET, val])).ok);
  const def = (await q('select * from customer_pets where id=$1', [PET]))[0];
  check('bawaan GPS dan detail', def.lost_found_gps_enabled === false && def.passport_gps_enabled === true && def.show_lost_found_details === false && Number(def.tag_number) >= 1001);
  for (let i = 0; i < 25; i++) await add(U2, C2, `P${i}`);
  check('jumlah anabul tidak dibatasi', (await me(U2, 'select id from customer_pets')).rows.length === 26);

  // --- riwayat ------------------------------------------------------------------------
  const child = {
    pet_vaccinations: [`(pet_id, vaccine_name, administered_on, clinic_name) values ($1,'Rabies','2026-01-02','Klinik Internal')`, 'vaccine_name'],
    pet_allergies: [`(pet_id, allergen, severity) values ($1,'Ayam','berat')`, 'allergen'],
    pet_medical_notes: [`(pet_id, description) values ($1,'Operasi 2025')`, 'description'],
    pet_veterinarian_contacts: [`(pet_id, clinic_name, phone, notes) values ($1,'Klinik Sehat','0215551234','CATATAN DOKTER')`, 'clinic_name'],
  };
  for (const [t, [sql, col]] of Object.entries(child)) {
    check(`${t}: pemilik menambah`, (await me(U, `insert into ${t} ${sql}`, [PET])).ok);
    check(`${t}: orang lain ditolak`, !(await me(U2, `insert into ${t} ${sql}`, [PET])).ok);
    check(`${t}: orang lain tidak melihat, mengubah, atau menghapus`, (await me(U2, `select * from ${t} where pet_id=$1`, [PET])).rows.length === 0
      && (await me(U2, `update ${t} set ${col}='x' where pet_id=$1`, [PET])).n === 0 && (await me(U2, `delete from ${t} where pet_id=$1`, [PET])).n === 0);
    check(`${t}: tidak bisa dipindah ke anabul orang lain`, !(await me(U, `update ${t} set pet_id=$1 where pet_id=$2`, [P2, PET])).ok);
    check(`${t}: anon ditolak`, !(await as('anon', null, `select * from ${t}`)).ok);
  }

  // --- aktivasi oleh admin ----------------------------------------------------------------
  const set = (u, pet, type, on) => me(u, 'select pet_set_feature($1,$2,$3)', [pet, type, on]);
  const link = async (type, pet = PET) => (await q('select * from pet_public_links where pet_id=$1 and link_type=$2', [pet, type]))[0];
  const pub = async (token, type) => (await as('anon', null, 'select public_pet($1,$2) r', [token, type])).r;
  check('pelanggan tidak bisa mengaktifkan', !(await set(U, PET, 'lost_found', true)).ok);
  check('pelanggan tidak bisa menulis tautan', !(await me(U, `insert into pet_public_links (pet_id, link_type, permanent_token, public_path) values ($1,'passport','aaaaaaaaaaaaaaaaaaaaaa','/p/a')`, [PET])).ok);
  check('staf tanpa izin ditolak', !(await set(STAFF, PET, 'lost_found', true)).ok);
  check('jenis fitur divalidasi', (await set(BOSS, PET, 'lain', true)).code === '22023');
  await me(BOSS, `select admin_set_role_permission('staff_admin','pets.manage_links',true)`);
  r = await set(STAFF, PET, 'lost_found', true);
  check('staf dengan izin bisa mengaktifkan', r.ok, r.err);
  check('passport belum ada', (await link('passport')) === undefined);
  await set(BOSS, PET, 'passport', true);
  const [L, K] = [await link('lost_found'), await link('passport')];
  check('token berbeda dan path stabil', L.permanent_token !== K.permanent_token && L.public_path === `/t/${L.permanent_token}` && K.public_path === `/p/${K.permanent_token}`, L.public_path);
  check('path tidak memuat data pelanggan', !L.public_path.includes(PET) && !L.public_path.includes('628'));
  await Promise.all(Array.from({ length: 6 }, () => set(BOSS, P2, 'lost_found', true)));
  check('aktivasi bersamaan membuat satu tautan', (await q('select count(*)::int n from pet_public_links where pet_id=$1', [P2]))[0].n === 1);
  for (const { id } of await q(`select id from customer_pets where customer_id=$1 and id<>$2`, [C2, P2])) await set(BOSS, id, 'passport', true);
  check('token unik', (await q('select count(*)::int n, count(distinct permanent_token)::int d from pet_public_links'))[0].n === (await q('select count(distinct permanent_token)::int d from pet_public_links'))[0].d);

  // --- fitur tidak saling menghapus; token tetap --------------------------------------------------
  // Pengaturan fitur hanya untuk admin (migrasi 1300).
  for (const set of ["lost_found_note='x'", "temperament='x'", "microchip_number='x'", "lost_found_button_label='x'", "lost_found_custom_message='x'", 'show_lost_found_details=true', 'lost_found_gps_enabled=true', "passport_whatsapp_message='x'", 'passport_gps_enabled=false']) {
    const x = await me(U, `update customer_pets set ${set} where id=$1`, [PET]);
    check(`pelanggan tidak bisa mengatur ${set}`, !x.ok && x.code === '42501', x.err);
  }
  check('pelanggan tidak bisa membuat anabul dengan pengaturan', (await me(U, `insert into customer_pets (customer_id, pet_name, pet_type, show_lost_found_details) values ($1,'X','cat',true)`, [C])).code === '42501');
  check('pelanggan tetap bisa mengubah biodata', (await me(U, `update customer_pets set color_markings=color_markings where id=$1`, [PET])).n === 1);
  await me(BOSS, `update customer_pets set lost_found_note='Tolong antar aku', temperament='Pemalu', microchip_number='985', lost_found_custom_message='LF', lost_found_button_label='Hubungi', special_notes='RAHASIA' where id=$1`, [PET]);
  await me(BOSS, `update customer_pets set passport_whatsapp_message='PASPOR', passport_gps_enabled=false where id=$1`, [PET]);
  let p = (await q('select * from customer_pets where id=$1', [PET]))[0];
  check('simpan Passport tidak menghapus Lost & Found', p.lost_found_note === 'Tolong antar aku' && p.lost_found_custom_message === 'LF' && p.lost_found_gps_enabled === false);
  await me(BOSS, `update customer_pets set lost_found_gps_enabled=true, lost_found_note='Baru' where id=$1`, [PET]);
  p = (await q('select * from customer_pets where id=$1', [PET]))[0];
  check('simpan Lost & Found tidak menghapus Passport', p.passport_whatsapp_message === 'PASPOR' && p.passport_gps_enabled === false);
  await me(U, `update customer_pets set pet_name='Mochi Baru', pet_type='dog' where id=$1`, [PET]);
  await q(`update customers set name='Nama Baru', phone='081200001111' where id=$1`, [C]);
  await set(BOSS, PET, 'lost_found', false);
  check('nonaktif menutup halaman', (await pub(L.permanent_token, 'lost_found')) === null);
  check('fitur lain tetap terbuka', (await pub(K.permanent_token, 'passport'))?.name === 'Mochi Baru');
  await set(BOSS, PET, 'lost_found', true);
  check('token tidak berubah setelah edit dan aktif lagi', (await link('lost_found')).permanent_token === L.permanent_token && (await link('passport')).permanent_token === K.permanent_token);

  // --- halaman publik -----------------------------------------------------------------------------------
  const lf = await pub(L.permanent_token, 'lost_found');
  check('Lost & Found: isi sesuai', lf.note === 'Baru' && lf.temperament === 'Pemalu' && lf.gps === true && lf.phone === '6281200001111');
  check('Lost & Found: detail tertutup bawaan', !('bio' in lf));
  await me(BOSS, 'update customer_pets set show_lost_found_details=true where id=$1', [PET]);
  const full = await pub(L.permanent_token, 'lost_found');
  check('Lost & Found: detail terbuka jika dipilih', full.bio.vaccinations.length === 1 && full.bio.allergies[0].allergen === 'Ayam' && full.bio.vets[0].phone === '0215551234');
  const pp = await pub(K.permanent_token, 'passport');
  check('Passport: bio selalu ada', pp.bio.medical[0].description === 'Operasi 2025' && pp.gps === false && pp.message === 'PASPOR');
  check('Passport: tanpa elemen Lost & Found', !['note', 'temperament', 'microchip', 'button_label'].some((k) => k in pp));
  for (const [n, x] of [['Lost & Found', full], ['Passport', pp]]) {
    const text = JSON.stringify(x);
    check(`${n}: tidak membocorkan data pribadi`, !['Rahasia', 'RAHASIA', 'Nama Baru', 'Rina', 'CATATAN DOKTER', 'Klinik Internal', PET, C, U, K.permanent_token, L.permanent_token].some((s) => text.includes(s)), text);
  }
  check('token tidak bisa dipakai di jenis lain', (await pub(L.permanent_token, 'passport')) === null && (await pub(K.permanent_token, 'lost_found')) === null);
  check('token salah dan nomor tag tidak membuka apa pun', (await pub('x', 'lost_found')) === null && (await pub(String(p.tag_number), 'passport')) === null && (await pub(null, null)) === null);
  for (const t of ['customer_pets', 'pet_public_links']) check(`anon tidak bisa membaca ${t}`, !(await as('anon', null, `select * from ${t}`)).ok);
  check('pelanggan melihat tautannya sendiri saja', (await me(U, 'select * from pet_public_links')).rows.length === 2);

  // --- ganti tautan, hapus --------------------------------------------------------------------------------
  const rot = (u, reason) => me(u, `select pet_rotate_link($1,'lost_found',$2)`, [PET, reason]);
  check('ganti tautan ditolak untuk pelanggan', !(await rot(U, 'tag hilang')).ok);
  check('ganti tautan butuh alasan', (await rot(BOSS, ' ')).code === '22023');
  check('ganti tautan berhasil', (await rot(BOSS, 'tag dicuri')).ok);
  const L2 = await link('lost_found');
  check('tautan lama mati, yang baru hidup, Passport tetap', (await pub(L.permanent_token, 'lost_found')) === null && (await pub(L2.permanent_token, 'lost_found')) !== null && L2.public_path === `/t/${L2.permanent_token}` && (await link('passport')).permanent_token === K.permanent_token);
  check('perubahan tautan tercatat', (await q(`select 1 from admin_audit_logs where entity_id=$1 and action like 'pet_link.%'`, [PET])).length >= 5);
  check('pemilik tidak bisa menghapus anabul bertautan', (await me(U, 'delete from customer_pets where id=$1', [PET])).n === 0);
  const plain = (await add(U, C, 'Salah ketik')).r;
  check('pemilik bisa menghapus anabul tanpa tautan', (await me(U, 'delete from customer_pets where id=$1', [plain])).n === 1);
  check('staf tanpa pets.delete tidak bisa menghapus', (await me(STAFF, 'delete from customer_pets where id=$1', [PET])).n !== 1);

  // --- admin dan foto -----------------------------------------------------------------------------------------
  check('staf tanpa pets.view tidak melihat', (await me(STAFF, 'select * from customer_pets')).rows.length === 0 || (await q(`select 1 from admin_role_permissions rp join admin_permissions p on p.id=rp.permission_id join admin_roles r on r.id=rp.role_id where r.code='staff_admin' and p.code='pets.view'`)).length === 1);
  check('admin melihat semua dan menambah untuk pelanggan', (await me(BOSS, 'select * from customer_pets')).rows.length === 27 && (await add(BOSS, C, 'Dari admin')).ok);
  const photo = (role, u, path) => as(role, u, 'select pet_set_photo($1,$2) r', [PET, path]);
  const f1 = `pet/${uuid()}.webp`;
  check('foto hanya lewat server', !(await photo('authenticated', U, f1)).ok);
  check('path foto divalidasi', (await photo('service_role', null, 'pet/../logo.webp')).code === '22023');
  await photo('service_role', null, f1);
  check('foto lama dikembalikan', (await photo('service_role', null, `pet/${uuid()}.webp`)).r === f1);
  check('can_access_pet', (await me(U, `select can_access_pet($1,'update') r`, [PET])).r === true && (await me(U2, `select can_access_pet($1,'update') r`, [PET])).r === false && (await me(BOSS, `select can_access_pet($1,'update') r`, [PET])).r === true);
  await me(BOSS, 'delete from customer_pets where id=$1', [PET]);
  check('hapus oleh admin tercatat dan riwayat ikut hilang', (await q(`select 1 from admin_audit_logs where entity_id=$1 and action='pet.deleted'`, [PET])).length === 1 && (await q('select 1 from pet_vaccinations where pet_id=$1', [PET])).length === 0);

  const fns = { public_pet: [true, true], pet_set_photo: [false, false], pet_set_feature: [false, true], pet_rotate_link: [false, true], pet_new_token: [false, false], pet_link_path: [false, false], can_access_pet: [false, true], is_my_customer: [false, true], pet_has_link: [false, true] };
  for (const [f, want] of Object.entries(fns)) {
    const [x] = await q(`select has_function_privilege('anon', oid, 'execute') a, has_function_privilege('authenticated', oid, 'execute') b from pg_proc where proname=$1`, [f]);
    check(`izin ${f}`, x.a === want[0] && x.b === want[1], JSON.stringify(x));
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
