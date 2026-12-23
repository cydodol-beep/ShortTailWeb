-- Migrasi 1700: izin Hapus pesanan terpisah dan izin bawaan per role.
-- 1. orders.delete (sensitif) untuk hapus permanen; Batalkan tetap orders.cancel.
-- 2. admin_role_default_permissions: daftar izin bawaan tiap role (relasional, bukan JSON).
-- 3. Role yang belum pernah diubah lewat matriks diisi sesuai bawaan.
-- 4. admin_apply_role_defaults(): tombol "Pakai bawaan" di matriks.
-- Aman dijalankan ulang.

-- ---------------------------------------------------------------------------
-- 1. Izin Hapus pesanan
-- ---------------------------------------------------------------------------
insert into public.admin_permissions (code, module, action, description)
values ('orders.delete', 'orders', 'delete', 'Menghapus pesanan permanen (sensitif)')
on conflict (code) do nothing;

-- Sama seperti versi 0600, hanya izin pertamanya yang berubah: orders.cancel -> orders.delete.
create or replace function public.delete_order(p_order_id uuid, p_restore_stock boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.delete');
  v_order public.orders%rowtype;
begin
  if p_restore_stock is null then
    raise exception 'pilihan stok wajib diisi' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;
  if v_order.paid_amount > 0 then
    perform public.order_require_permission('orders.refund');
  end if;
  if p_restore_stock then
    perform public.order_restore_stock(p_order_id);
  end if;
  delete from public.orders o where o.id = p_order_id;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'order.deleted', 'order', p_order_id::text,
          format('%s, status %s, total %s, dibayar %s, stok dikembalikan: %s, alasan: %s', v_order.custom_order_id,
                 v_order.status, v_order.total_amount, v_order.paid_amount, p_restore_stock, btrim(p_reason)));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Daftar izin bawaan per role
-- ---------------------------------------------------------------------------
create table if not exists public.admin_role_default_permissions (
  id uuid primary key default gen_random_uuid(),
  role_id uuid not null references public.admin_roles(id) on delete cascade,
  permission_id uuid not null references public.admin_permissions(id) on delete cascade,
  constraint admin_role_default_permissions_unique unique (role_id, permission_id)
);
create index if not exists idx_admin_role_default_permissions_permission_id
  on public.admin_role_default_permissions(permission_id);

-- Hanya dibaca dan ditulis oleh fungsi di database; browser tidak perlu.
alter table public.admin_role_default_permissions enable row level security;
revoke all on public.admin_role_default_permissions from anon, authenticated;

with wanted(role_code, permission_code) as (
  -- Staff Kasir: Kasir dan Pesanan (Kelola, tanpa Hapus), Pelanggan tanpa hapus, sisanya lihat.
  select 'staff_cashier', unnest(array[
    'pos.access', 'pos.checkout', 'pos.apply_discount',
    'orders.view', 'orders.create', 'orders.update_status', 'orders.cancel',
    'customers.view', 'customers.create', 'customers.update',
    'products.view', 'categories.view', 'inventory.view', 'shipping.view'])
  union all
  -- Staff Anabul: Anabul tanpa hapus, Pelanggan lihat.
  select 'staff_pets', unnest(array['pets.view', 'pets.create', 'pets.update', 'pets.manage_links', 'customers.view'])
  union all
  -- Staff Admin: katalog, stok, dan pelanggan Kelola; Pesanan dan Pengiriman lihat.
  select 'staff_admin', unnest(array[
    'products.view', 'products.create', 'products.update', 'products.update_price', 'products.delete',
    'categories.view', 'categories.manage',
    'inventory.view', 'inventory.update_stock', 'inventory.adjust_stock',
    'customers.view', 'customers.create', 'customers.update', 'customers.delete',
    'orders.view', 'shipping.view'])
  union all
  -- Supervisor: semua izin operasional yang tidak sensitif, ditambah persetujuan diskon.
  select 'supervisor_admin', ap.code from public.admin_permissions ap
  where ap.description not like '%(sensitif)%'
    and ap.module not in ('admin_users', 'admin_roles', 'admin_permissions', 'audit_logs')
  union all
  select 'supervisor_admin', unnest(array['orders.approve_discount',
    'admin_users.view', 'admin_roles.view', 'admin_permissions.view', 'audit_logs.view'])
)
insert into public.admin_role_default_permissions (role_id, permission_id)
select r.id, ap.id
from wanted w
join public.admin_roles r on r.code = w.role_code
join public.admin_permissions ap on ap.code = w.permission_code
on conflict (role_id, permission_id) do nothing;

-- ---------------------------------------------------------------------------
-- 3. Role yang belum pernah diubah lewat matriks ikut bawaan
-- ---------------------------------------------------------------------------
-- Role yang pernah diubah Master tidak disentuh, jadi menjalankan ulang tidak menimpa pilihannya.
-- granted_by wajib diisi: tanpa Master Admin aktif, langkah ini dilewati dan Master memakai tombol nanti.
do $$
declare
  v_master uuid;
begin
  select ur.user_id into v_master
  from public.admin_user_roles ur join public.admin_roles ar on ar.id = ur.role_id
  where ar.code = 'master_admin' and ur.is_active
  order by ur.assigned_at limit 1;
  if v_master is null then
    return;
  end if;

  insert into public.admin_role_permissions (role_id, permission_id, granted_by)
  select d.role_id, d.permission_id, v_master
  from public.admin_role_default_permissions d
  where not exists (select 1 from public.admin_permission_change_logs l where l.role_id = d.role_id)
  on conflict (role_id, permission_id) do nothing;

  delete from public.admin_role_permissions rp
  using public.admin_roles r
  where r.id = rp.role_id
    and r.code <> 'master_admin'
    and exists (select 1 from public.admin_role_default_permissions d where d.role_id = rp.role_id)
    and not exists (select 1 from public.admin_permission_change_logs l where l.role_id = rp.role_id)
    and not exists (select 1 from public.admin_role_default_permissions d
                    where d.role_id = rp.role_id and d.permission_id = rp.permission_id);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Tombol "Pakai bawaan"
-- ---------------------------------------------------------------------------
create or replace function public.admin_apply_role_defaults(p_role_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role_id uuid;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('admin_permissions.manage') then
    raise exception 'forbidden: admin_permissions.manage' using errcode = '42501';
  end if;
  if p_role_code = 'master_admin' then
    raise exception 'permission role % dilindungi sistem', p_role_code using errcode = '42501';
  end if;
  select r.id into v_role_id from public.admin_roles r where r.code = p_role_code and r.is_active;
  if v_role_id is null then
    raise exception 'role tidak dikenal' using errcode = '22023';
  end if;

  -- Catat dulu selisihnya, lalu ubah. Izin yang sudah sesuai tidak dicatat.
  insert into public.admin_permission_change_logs (actor_user_id, role_id, permission_id, change_type)
  select v_actor, v_role_id, d.permission_id, 'grant'
  from public.admin_role_default_permissions d
  where d.role_id = v_role_id
    and not exists (select 1 from public.admin_role_permissions rp where rp.role_id = v_role_id and rp.permission_id = d.permission_id)
  union all
  select v_actor, v_role_id, rp.permission_id, 'revoke'
  from public.admin_role_permissions rp
  where rp.role_id = v_role_id
    and not exists (select 1 from public.admin_role_default_permissions d where d.role_id = v_role_id and d.permission_id = rp.permission_id);

  delete from public.admin_role_permissions rp
  where rp.role_id = v_role_id
    and not exists (select 1 from public.admin_role_default_permissions d where d.role_id = v_role_id and d.permission_id = rp.permission_id);
  insert into public.admin_role_permissions (role_id, permission_id, granted_by)
  select v_role_id, d.permission_id, v_actor from public.admin_role_default_permissions d where d.role_id = v_role_id
  on conflict (role_id, permission_id) do nothing;

  insert into public.admin_audit_logs (actor_user_id, action, target_role_id, entity_type)
  values (v_actor, 'permission.defaults_applied', v_role_id, 'admin_role_permissions');
end;
$$;

revoke all on function public.admin_apply_role_defaults(text) from public, anon;
grant execute on function public.admin_apply_role_defaults(text) to authenticated;
