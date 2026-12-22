-- =============================================================================
-- ShortTail.id — 20261221000200_customers_auth_link.sql
-- STATUS: DRAFT (PROPOSED). Belum dijalankan.
-- Sumber: blueprint V2_Updated bagian 3.5 dan 3.10.
-- Prinsip: additive. Tidak ada backfill, tidak ada unique phone index, tidak ada
-- NOT NULL pada phone. Itu menunggu audit duplikat dan keputusan bisnis.
-- Prasyarat: tabel public.customers sudah ada (verifikasi di skema live).
-- =============================================================================

do $$
begin
  if to_regclass('public.customers') is null then
    raise exception 'public.customers tidak ditemukan. Audit skema live dulu.';
  end if;
end $$;

alter table public.customers
  add column if not exists auth_user_id uuid unique
    references auth.users(id) on delete set null,
  add column if not exists phone_normalized text,
  add column if not exists phone_verification_status text not null default 'unverified',
  add column if not exists phone_verified_at timestamptz,
  add column if not exists updated_at timestamptz not null default now();

do $$
begin
  alter table public.customers
    add constraint customers_phone_verification_status_check
    check (phone_verification_status in ('unverified', 'manually_verified', 'otp_verified'));
exception when duplicate_object then null;
end $$;

-- Format kanonik 628 untuk nomor yang sudah dinormalisasi. Dibiarkan NULL untuk data legacy.
do $$
begin
  alter table public.customers
    add constraint customers_phone_normalized_format_check
    check (phone_normalized is null or phone_normalized ~ '^628[0-9]{8,11}$');
exception when duplicate_object then null;
end $$;

create index if not exists idx_customers_auth_user_id on public.customers(auth_user_id);
create index if not exists idx_customers_phone_normalized on public.customers(phone_normalized);

-- Dengan sengaja TIDAK dibuat di sini:
--   create unique index customers_phone_normalized_unique
--     on public.customers(phone_normalized) where phone_normalized is not null;
-- Buat hanya setelah duplikat diaudit dan diselesaikan bersama pemilik bisnis.

-- Pelanggan hanya bisa membaca baris customers yang terhubung ke akunnya sendiri.
-- Pastikan kebijakan RLS admin yang ada tidak ikut terhapus. Migrasi ini tidak menghapus policy.
alter table public.customers enable row level security;

drop policy if exists customers_select_linked_self on public.customers;
create policy customers_select_linked_self on public.customers
  for select to authenticated
  using (auth_user_id = (select auth.uid()));

-- Anon tidak pernah boleh membaca customers. Authenticated hanya melihat barisnya sendiri
-- lewat RLS. Grant select dibutuhkan agar subquery RLS keranjang bisa dievaluasi.
revoke all on public.customers from anon;
grant select on public.customers to authenticated;
