-- =============================================================================
-- ShortTail.id - 20261221001400_admin_users.sql
-- Pengelolaan admin khusus Master Admin, dan dua role baru: Staff Kasir dan Staff Anabul.
-- Butuh migrasi 0100, 0400, 0440, dan 1200. Aman dijalankan ulang.
-- =============================================================================
begin;

-- ---------------------------------------------------------------------------
-- 1. Role
-- ---------------------------------------------------------------------------
alter table public.admin_roles drop constraint if exists admin_roles_code_check;
alter table public.admin_roles add constraint admin_roles_code_check
  check (code in ('master_admin', 'supervisor_admin', 'staff_cashier', 'staff_pets', 'staff_admin'));

update public.admin_roles set name = 'Supervisor' where code = 'supervisor_admin' and name <> 'Supervisor';

-- Izin awal hanya diberikan sekali, saat role-nya dibuat. Menjalankan ulang migrasi ini
-- tidak mengembalikan izin yang sudah dicabut Master Admin.
do $$
declare
  v_master uuid;
  v_role uuid;
  r record;
begin
  select ur.user_id into v_master
  from public.admin_user_roles ur join public.admin_roles ar on ar.id = ur.role_id
  where ar.code = 'master_admin' and ur.is_active
  order by ur.assigned_at limit 1;

  for r in select * from (values
    ('staff_cashier', 'Staff Kasir', 'Melayani kasir dan pesanan.',
      array['pos.access', 'pos.checkout', 'pos.apply_discount', 'orders.view', 'orders.create', 'orders.update_status',
            'customers.view', 'customers.create', 'products.view', 'categories.view', 'shipping.view']),
    ('staff_pets', 'Staff Anabul', 'Mengurus profil anabul, Lost & Found, dan Passport.',
      array['pets.view', 'pets.create', 'pets.update', 'pets.manage_links', 'customers.view'])
  ) as t(code, name, description, permissions)
  loop
    v_role := null;
    insert into public.admin_roles (code, name, description, is_system_role)
    values (r.code, r.name, r.description, true)
    on conflict (code) do nothing
    returning id into v_role;
    if v_role is not null and v_master is not null then
      insert into public.admin_role_permissions (role_id, permission_id, granted_by)
      select v_role, p.id, v_master from public.admin_permissions p where p.code = any (r.permissions)
      on conflict (role_id, permission_id) do nothing;
    end if;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Penjaga: hanya Master Admin aktif
-- ---------------------------------------------------------------------------
create or replace function public.is_master_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.admin_user_roles ur join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = (select auth.uid()) and ur.is_active and r.is_active and r.code = 'master_admin')
$$;

-- Mengembalikan pemanggil. Target tidak boleh diri sendiri atau Master Admin.
create or replace function public.admin_require_master(p_target uuid)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null or not public.is_master_admin() then
    raise exception 'Hanya Master Admin yang bisa mengelola admin.' using errcode = '42501';
  end if;
  if p_target = v_actor then
    raise exception 'Anda tidak bisa mengubah akun Anda sendiri di sini.' using errcode = '42501';
  end if;
  if exists (select 1 from public.admin_user_roles ur join public.admin_roles r on r.id = ur.role_id
             where ur.user_id = p_target and r.code = 'master_admin') then
    raise exception 'Akun Master Admin tidak bisa diubah di sini.' using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Daftar admin: satu baris per orang
-- ---------------------------------------------------------------------------
create or replace function public.admin_accounts()
returns table (user_id uuid, email text, name text, role_code text, is_active boolean, assigned_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.has_admin_permission('admin_users.view') then
    raise exception 'forbidden: admin_users.view' using errcode = '42501';
  end if;
  return query
    select x.user_id, x.email, x.name, x.role_code, x.is_active, x.assigned_at
    from (
      select distinct on (ur.user_id) ur.user_id, u.email::text as email, p.display_name as name,
             r.code as role_code, ur.is_active, ur.assigned_at
      from public.admin_user_roles ur
      join public.admin_roles r on r.id = ur.role_id
      join auth.users u on u.id = ur.user_id
      left join public.profiles p on p.id = ur.user_id
      order by ur.user_id, ur.is_active desc, ur.assigned_at desc
    ) x
    order by x.role_code <> 'master_admin', x.is_active desc, coalesce(x.name, x.email);
end;
$$;
drop function if exists public.admin_list_admins();

-- Dipakai fungsi manage-admin sebelum membuat akun baru.
create or replace function public.admin_find_account(p_email text)
returns table (user_id uuid, is_admin boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform public.admin_require_master(null);
  return query
    select u.id, exists (select 1 from public.admin_user_roles ur where ur.user_id = u.id)
    from auth.users u where lower(u.email::text) = lower(btrim(p_email)) limit 1;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Ubah role, nama, status, hapus
-- ---------------------------------------------------------------------------
-- Satu baris per admin; riwayatnya ada di admin_audit_logs. Admin yang nonaktif tetap nonaktif.
create or replace function public.admin_assign_role(p_target uuid, p_role_code text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.admin_require_master(p_target);
  v_role uuid;
  v_active boolean;
begin
  select r.id into v_role from public.admin_roles r
  where r.code = p_role_code and r.is_active and r.code <> 'master_admin';
  if v_role is null then
    raise exception 'Role tidak dikenal.' using errcode = '22023';
  end if;
  perform 1 from auth.users u where u.id = p_target for key share;
  if not found then
    raise exception 'Akun tidak ditemukan.' using errcode = '22023';
  end if;
  select bool_or(ur.is_active) into v_active from public.admin_user_roles ur where ur.user_id = p_target;
  delete from public.admin_user_roles where user_id = p_target;
  insert into public.admin_user_roles (user_id, role_id, assigned_by, is_active)
  values (p_target, v_role, v_actor, coalesce(v_active, true));
  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, target_role_id, entity_type)
  values (v_actor, 'admin.role_assigned', p_target, v_role, 'admin_user_roles');
end;
$$;

create or replace function public.admin_set_active(p_target uuid, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.admin_require_master(p_target);
  v_row uuid;
begin
  -- Data lama bisa punya beberapa baris per orang; hanya yang terbaru yang dipakai.
  select ur.id into v_row from public.admin_user_roles ur
  where ur.user_id = p_target order by ur.is_active desc, ur.assigned_at desc limit 1;
  if v_row is null then
    raise exception 'Admin tidak ditemukan.' using errcode = '22023';
  end if;
  update public.admin_user_roles set is_active = p_active where id = v_row;
  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, entity_type)
  values (v_actor, case when p_active then 'admin.reactivated' else 'admin.deactivated' end, p_target, 'admin_user_roles');
end;
$$;

create or replace function public.admin_set_name(p_target uuid, p_name text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.admin_require_master(p_target);
begin
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'Nama harus 2 sampai 120 huruf.' using errcode = '22023';
  end if;
  if not exists (select 1 from public.admin_user_roles ur where ur.user_id = p_target) then
    raise exception 'Admin tidak ditemukan.' using errcode = '22023';
  end if;
  insert into public.profiles (id, role, display_name) values (p_target, 'customer', btrim(p_name))
  on conflict (id) do update set display_name = excluded.display_name;
  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, entity_type)
  values (v_actor, 'admin.renamed', p_target, 'profiles');
end;
$$;

-- Mencabut akses admin. Akun login dan riwayat kerjanya tidak dihapus.
create or replace function public.admin_remove(p_target uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.admin_require_master(p_target);
begin
  delete from public.admin_user_roles where user_id = p_target;
  if not found then
    raise exception 'Admin tidak ditemukan.' using errcode = '22023';
  end if;
  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, entity_type)
  values (v_actor, 'admin.removed', p_target, 'admin_user_roles');
end;
$$;

-- Catatan untuk tindakan yang dikerjakan fungsi manage-admin.
create or replace function public.admin_log_account(p_target uuid, p_action text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.admin_require_master(p_target);
begin
  if p_action not in ('admin.invited', 'admin.link_created', 'admin.email_changed') then
    raise exception 'Tindakan tidak dikenal.' using errcode = '22023';
  end if;
  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, entity_type)
  values (v_actor, p_action, p_target, 'auth.users');
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Matriks permission: semua role selain Master Admin
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role_permission(p_role_code text, p_permission_code text, p_grant boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role_id uuid;
  v_perm_id uuid;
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
  select ap.id into v_perm_id from public.admin_permissions ap where ap.code = p_permission_code;
  if v_role_id is null or v_perm_id is null then
    raise exception 'role atau permission tidak dikenal' using errcode = '22023';
  end if;

  if p_grant then
    insert into public.admin_role_permissions (role_id, permission_id, granted_by)
    values (v_role_id, v_perm_id, v_actor)
    on conflict (role_id, permission_id) do nothing;
  else
    delete from public.admin_role_permissions where role_id = v_role_id and permission_id = v_perm_id;
  end if;

  insert into public.admin_permission_change_logs (actor_user_id, role_id, permission_id, change_type)
  values (v_actor, v_role_id, v_perm_id, case when p_grant then 'grant' else 'revoke' end);
  insert into public.admin_audit_logs (actor_user_id, action, target_role_id, permission_code, entity_type)
  values (v_actor, case when p_grant then 'permission.granted' else 'permission.revoked' end, v_role_id, p_permission_code, 'admin_role_permissions');
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Hak eksekusi
-- ---------------------------------------------------------------------------
do $$
declare
  f text;
begin
  foreach f in array array[
    'is_master_admin()', 'admin_accounts()', 'admin_find_account(text)', 'admin_assign_role(uuid, text)',
    'admin_set_active(uuid, boolean)', 'admin_set_name(uuid, text)', 'admin_remove(uuid)', 'admin_log_account(uuid, text)',
    'admin_set_role_permission(text, text, boolean)']
  loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end;
$$;
revoke all on function public.admin_require_master(uuid) from public, anon, authenticated;

commit;
