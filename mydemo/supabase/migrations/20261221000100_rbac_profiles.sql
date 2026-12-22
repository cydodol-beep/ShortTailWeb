-- =============================================================================
-- ShortTail.id — 20261221000100_rbac_profiles.sql
-- STATUS: DRAFT (PROPOSED). Belum dijalankan di database mana pun.
-- Sumber: blueprint V2_Updated bagian 3.10 dan 3.10A.
-- Prasyarat: audit skema live, audit auth.users, dan audit trigger auth yang ada.
-- Idempotent: aman dijalankan ulang.
-- Rollback: lihat docs/phase2-database-contract.md bagian Rollback.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Profil aplikasi untuk setiap identitas Supabase Auth
-- ---------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  -- Nilai 'owner','admin','cashier' adalah kompatibilitas legacy.
  -- Otorisasi admin kanonik berasal dari admin_user_roles, bukan kolom ini.
  role text not null default 'customer'
    check (role in ('owner', 'admin', 'cashier', 'customer')),
  display_name text,
  avatar_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Pengguna baru selalu mendapat role customer terkecil. user_metadata.role diabaikan.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, role, display_name, avatar_url)
  values (
    new.id,
    'customer',
    nullif(new.raw_user_meta_data ->> 'full_name', ''),
    nullif(new.raw_user_meta_data ->> 'avatar_url', '')
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

alter table public.profiles enable row level security;

-- Pengguna hanya bisa membaca profilnya sendiri. Kolom role tidak pernah bisa diubah dari klien.
drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self on public.profiles
  for select to authenticated
  using (id = (select auth.uid()));

revoke all on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;
grant update (display_name, avatar_url, updated_at) on public.profiles to authenticated;

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- 2. Tabel RBAC admin (blueprint 3.10A)
-- ---------------------------------------------------------------------------
create table if not exists public.admin_roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique
    check (code in ('master_admin', 'supervisor_admin', 'staff_admin')),
  name text not null,
  description text,
  is_system_role boolean not null default true,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.admin_permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  module text not null,
  action text not null,
  description text not null,
  created_at timestamptz not null default now(),
  constraint admin_permissions_code_matches check (code = module || '.' || action)
);

create table if not exists public.admin_user_roles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  role_id uuid not null references public.admin_roles(id),
  assigned_by uuid not null references auth.users(id),
  assigned_at timestamptz not null default now(),
  is_active boolean not null default true
);

-- Satu user hanya boleh punya satu role admin aktif. Duplikat legacy harus diaudit dulu.
create unique index if not exists admin_user_roles_one_active_per_user
  on public.admin_user_roles(user_id) where is_active;
create index if not exists idx_admin_user_roles_role_id on public.admin_user_roles(role_id);
create index if not exists idx_admin_user_roles_assigned_by on public.admin_user_roles(assigned_by);

create table if not exists public.admin_role_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  permission_id uuid not null references public.admin_permissions(id) on delete cascade,
  granted_by uuid not null references auth.users(id),
  granted_at timestamptz not null default now(),
  constraint admin_role_permissions_unique unique (role_id, permission_id)
);
create index if not exists idx_admin_role_permissions_permission_id
  on public.admin_role_permissions(permission_id);
create index if not exists idx_admin_role_permissions_granted_by
  on public.admin_role_permissions(granted_by);

create table if not exists public.admin_audit_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid references auth.users(id) on delete set null,
  action text not null,
  target_user_id uuid references auth.users(id) on delete set null,
  target_role_id uuid references public.admin_roles(id) on delete set null,
  permission_code text,
  entity_type text,
  entity_id text,
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_audit_logs_actor on public.admin_audit_logs(actor_user_id, created_at desc);
create index if not exists idx_admin_audit_logs_target on public.admin_audit_logs(target_user_id, created_at desc);
create index if not exists idx_admin_audit_logs_created on public.admin_audit_logs(created_at desc);

create table if not exists public.admin_permission_change_logs (
  id uuid primary key default gen_random_uuid(),
  actor_user_id uuid not null references auth.users(id),
  role_id uuid not null references public.admin_roles(id),
  permission_id uuid not null references public.admin_permissions(id),
  change_type text not null check (change_type in ('grant', 'revoke')),
  created_at timestamptz not null default now()
);
create index if not exists idx_admin_perm_change_actor on public.admin_permission_change_logs(actor_user_id, created_at desc);
create index if not exists idx_admin_perm_change_role on public.admin_permission_change_logs(role_id);
create index if not exists idx_admin_perm_change_permission on public.admin_permission_change_logs(permission_id);

-- ---------------------------------------------------------------------------
-- 3. Seed idempotent: tiga role tetap dan katalog permission awal
-- ---------------------------------------------------------------------------
insert into public.admin_roles (code, name, description, is_system_role)
values
  ('master_admin', 'Master Admin', 'Pemilik sistem. Mengatur akses admin dan permission.', true),
  ('supervisor_admin', 'Supervisor Admin', 'Mengawasi operasional. Permission diberikan oleh Master Admin.', true),
  ('staff_admin', 'Staff Admin', 'Tugas harian. Permission minimal diberikan oleh Master Admin.', true)
on conflict (code) do nothing;

insert into public.admin_permissions (code, module, action, description)
values
  ('dashboard.view', 'dashboard', 'view', 'Melihat dashboard admin'),
  ('products.view', 'products', 'view', 'Melihat produk'),
  ('products.create', 'products', 'create', 'Membuat produk'),
  ('products.update', 'products', 'update', 'Mengubah produk'),
  ('products.delete', 'products', 'delete', 'Menghapus produk'),
  ('products.update_price', 'products', 'update_price', 'Mengubah harga produk'),
  ('inventory.view', 'inventory', 'view', 'Melihat stok'),
  ('inventory.update_stock', 'inventory', 'update_stock', 'Mengubah stok'),
  ('inventory.adjust_stock', 'inventory', 'adjust_stock', 'Menyesuaikan stok'),
  ('categories.view', 'categories', 'view', 'Melihat kategori'),
  ('categories.manage', 'categories', 'manage', 'Mengelola kategori'),
  ('orders.view', 'orders', 'view', 'Melihat pesanan'),
  ('orders.create', 'orders', 'create', 'Membuat pesanan'),
  ('orders.update_status', 'orders', 'update_status', 'Mengubah status pesanan'),
  ('orders.cancel', 'orders', 'cancel', 'Membatalkan pesanan'),
  ('orders.refund', 'orders', 'refund', 'Refund pesanan (sensitif)'),
  ('orders.approve_discount', 'orders', 'approve_discount', 'Menyetujui diskon (sensitif)'),
  ('pos.access', 'pos', 'access', 'Membuka POS'),
  ('pos.checkout', 'pos', 'checkout', 'Checkout di POS'),
  ('pos.apply_discount', 'pos', 'apply_discount', 'Memberi diskon di POS'),
  ('customers.view', 'customers', 'view', 'Melihat pelanggan'),
  ('customers.create', 'customers', 'create', 'Membuat pelanggan'),
  ('customers.update', 'customers', 'update', 'Mengubah pelanggan'),
  ('customers.delete', 'customers', 'delete', 'Menghapus pelanggan'),
  ('pets.view', 'pets', 'view', 'Melihat data hewan'),
  ('pets.create', 'pets', 'create', 'Membuat data hewan'),
  ('pets.update', 'pets', 'update', 'Mengubah data hewan'),
  ('pets.delete', 'pets', 'delete', 'Menghapus data hewan'),
  ('resellers.view', 'resellers', 'view', 'Melihat reseller'),
  ('resellers.manage', 'resellers', 'manage', 'Mengelola reseller'),
  ('consignment.settle', 'consignment', 'settle', 'Settlement konsinyasi (sensitif)'),
  ('reports.view', 'reports', 'view', 'Melihat laporan'),
  ('reports.export', 'reports', 'export', 'Ekspor laporan'),
  ('shipping.view', 'shipping', 'view', 'Melihat pengiriman'),
  ('shipping.manage', 'shipping', 'manage', 'Mengelola pengiriman'),
  ('payments.view', 'payments', 'view', 'Melihat pembayaran'),
  ('payments.manage', 'payments', 'manage', 'Mengelola pembayaran'),
  ('store_settings.view', 'store_settings', 'view', 'Melihat pengaturan toko'),
  ('store_settings.update', 'store_settings', 'update', 'Mengubah pengaturan toko'),
  ('admin_users.view', 'admin_users', 'view', 'Melihat akun admin'),
  ('admin_users.invite', 'admin_users', 'invite', 'Mengundang admin (sensitif)'),
  ('admin_users.deactivate', 'admin_users', 'deactivate', 'Menonaktifkan admin (sensitif)'),
  ('admin_roles.view', 'admin_roles', 'view', 'Melihat role admin'),
  ('admin_roles.assign', 'admin_roles', 'assign', 'Menetapkan role admin (sensitif)'),
  ('admin_permissions.view', 'admin_permissions', 'view', 'Melihat matriks permission'),
  ('admin_permissions.manage', 'admin_permissions', 'manage', 'Mengubah matriks permission (sensitif)'),
  ('audit_logs.view', 'audit_logs', 'view', 'Melihat audit log')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- 4. Fungsi otorisasi untuk RLS dan RPC
-- ---------------------------------------------------------------------------
-- Admin aktif: punya satu role admin aktif yang juga aktif.
create or replace function public.is_active_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = (select auth.uid())
      and ur.is_active
      and r.is_active
  )
$$;

-- Permission eksplisit. Master Admin mendapat semua permission (dilindungi sistem).
-- Absen dari grant = tolak. Akun nonaktif kehilangan akses karena ur.is_active = false.
create or replace function public.has_admin_permission(p_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = (select auth.uid())
      and ur.is_active
      and r.is_active
      and r.code = 'master_admin'
  )
  or exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    join public.admin_role_permissions rp on rp.role_id = r.id
    join public.admin_permissions ap on ap.id = rp.permission_id
    where ur.user_id = (select auth.uid())
      and ur.is_active
      and r.is_active
      and ap.code = p_code
  )
$$;

revoke all on function public.is_active_admin() from public, anon;
revoke all on function public.has_admin_permission(text) from public, anon;
grant execute on function public.is_active_admin() to authenticated;
grant execute on function public.has_admin_permission(text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. RLS untuk seluruh tabel RBAC. Default tolak. Tulis hanya lewat fungsi trusted.
-- ---------------------------------------------------------------------------
alter table public.admin_roles enable row level security;
alter table public.admin_permissions enable row level security;
alter table public.admin_user_roles enable row level security;
alter table public.admin_role_permissions enable row level security;
alter table public.admin_audit_logs enable row level security;
alter table public.admin_permission_change_logs enable row level security;

revoke all on public.admin_roles, public.admin_permissions, public.admin_user_roles,
  public.admin_role_permissions, public.admin_audit_logs, public.admin_permission_change_logs
  from anon, authenticated;

grant select on public.admin_roles, public.admin_permissions, public.admin_role_permissions
  to authenticated;
grant select on public.admin_user_roles to authenticated;
grant select on public.admin_audit_logs, public.admin_permission_change_logs to authenticated;

drop policy if exists admin_roles_select_admin on public.admin_roles;
create policy admin_roles_select_admin on public.admin_roles
  for select to authenticated
  using ((select public.is_active_admin()));

drop policy if exists admin_permissions_select_admin on public.admin_permissions;
create policy admin_permissions_select_admin on public.admin_permissions
  for select to authenticated
  using ((select public.is_active_admin()));

drop policy if exists admin_role_permissions_select_admin on public.admin_role_permissions;
create policy admin_role_permissions_select_admin on public.admin_role_permissions
  for select to authenticated
  using ((select public.has_admin_permission('admin_permissions.view')));

-- Admin hanya melihat barisnya sendiri. Melihat semua akun butuh admin_users.view.
drop policy if exists admin_user_roles_select on public.admin_user_roles;
create policy admin_user_roles_select on public.admin_user_roles
  for select to authenticated
  using (
    user_id = (select auth.uid())
    or (select public.has_admin_permission('admin_users.view'))
  );

drop policy if exists admin_audit_logs_select on public.admin_audit_logs;
create policy admin_audit_logs_select on public.admin_audit_logs
  for select to authenticated
  using ((select public.has_admin_permission('audit_logs.view')));

drop policy if exists admin_perm_change_logs_select on public.admin_permission_change_logs;
create policy admin_perm_change_logs_select on public.admin_permission_change_logs
  for select to authenticated
  using ((select public.has_admin_permission('audit_logs.view')));

-- Tidak ada policy INSERT/UPDATE/DELETE untuk authenticated. Perubahan RBAC
-- dilakukan oleh RPC trusted (lihat docs/phase2-database-contract.md, bagian RPC).
