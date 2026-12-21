-- =============================================================================
-- ShortTail.id — AUDIT SKEMA LIVE (READ-ONLY)
-- Jalankan di Supabase Dashboard → SQL Editor (project dev). Hanya SELECT.
-- Salin hasilnya (per bagian) dan kirim ke pengembang. Jangan kirim data pelanggan.
-- =============================================================================

-- A. Daftar tabel dan jumlah baris perkiraan (tanpa isi data)
select c.relname as table_name, c.reltuples::bigint as approx_rows, c.relrowsecurity as rls_enabled
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind in ('r','p')
order by c.relname;

-- B. Kolom per tabel
select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
order by table_name, ordinal_position;

-- C. Kolom JSON/JSONB (harus kosong untuk tabel aplikasi; catat yang ada)
select table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public' and data_type in ('json','jsonb')
order by table_name, column_name;

-- D. Constraint (PK, FK, unique, check)
select conrelid::regclass as table_name, conname, contype, pg_get_constraintdef(oid) as definition
from pg_constraint
where connamespace = 'public'::regnamespace
order by table_name, conname;

-- E. Index
select tablename, indexname, indexdef
from pg_indexes
where schemaname = 'public'
order by tablename, indexname;

-- F. Kebijakan RLS yang sudah ada
select tablename, policyname, cmd, roles, qual, with_check
from pg_policies
where schemaname = 'public'
order by tablename, policyname;

-- G. Grant langsung ke anon dan authenticated pada tabel public
select table_name, grantee, string_agg(privilege_type, ', ' order by privilege_type) as privileges
from information_schema.role_table_grants
where table_schema = 'public' and grantee in ('anon','authenticated')
group by table_name, grantee
order by table_name, grantee;

-- H. Fungsi di schema public (RPC) dan apakah SECURITY DEFINER
select p.proname as function_name, pg_get_function_identity_arguments(p.oid) as args,
       p.prosecdef as security_definer, p.proconfig as search_path_config
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
order by p.proname;

-- I. Trigger di schema public dan di auth.users (cek duplikat sebelum membuat trigger baru)
select event_object_schema as schema_name, event_object_table as table_name, trigger_name, action_timing, event_manipulation
from information_schema.triggers
where event_object_schema in ('public','auth')
order by schema_name, table_name, trigger_name;

-- J. Jumlah akun auth dan profil (tanpa data pribadi)
select (select count(*) from auth.users) as auth_users,
       to_regclass('public.profiles') is not null as profiles_table_exists;

-- K. Duplikat nomor telepon (hanya jumlah, tanpa nomornya)
select count(*) as duplicate_phone_groups
from (
  select regexp_replace(phone, '\D', '', 'g') as digits
  from public.customers
  where phone is not null
  group by 1
  having count(*) > 1
) d;

-- L. Format telepon yang belum dinormalisasi (hanya jumlah)
select
  count(*) filter (where phone like '08%') as legacy_08_format,
  count(*) filter (where phone like '62%' or phone like '+62%') as already_62,
  count(*) filter (where phone is null or phone = '') as missing
from public.customers;

-- M. Storage bucket
select id, name, public as is_public
from storage.buckets
order by name;

-- N. Versi Postgres dan ekstensi
select version();
select extname, extversion from pg_extension order by extname;
