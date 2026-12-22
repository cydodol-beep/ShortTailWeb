-- =============================================================================
-- ShortTail.id — 20261221000400_admin_rbac_rpcs.sql
-- STATUS: DRAFT (PROPOSED). Belum dijalankan di database mana pun.
-- Sumber: blueprint V2_Updated bagian 3.10A (Trusted provisioning and authorization functions).
-- Semua perubahan RBAC lewat fungsi ini. Authenticated tidak punya INSERT/UPDATE/DELETE
-- langsung pada tabel RBAC (lihat 20261221000100).
-- Idempotent: aman dijalankan ulang.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- admin_my_permissions(): permission efektif pengguna saat ini, untuk navigasi.
-- Navigasi hanya kosmetik. Backend tetap memeriksa setiap aksi.
-- ---------------------------------------------------------------------------
create or replace function public.admin_my_permissions()
returns table (permission_code text)
language sql
stable
security definer
set search_path = ''
as $$
  select ap.code
  from public.admin_permissions ap
  where public.has_admin_permission(ap.code)
$$;

-- ---------------------------------------------------------------------------
-- admin_assign_role(target, role_code)
-- Menetapkan role supervisor_admin atau staff_admin. Master Admin tidak bisa
-- ditetapkan lewat fungsi ini; itu hanya prosedur bootstrap/owner tersendiri.
-- Menggantikan penugasan aktif yang lama secara atomik.
-- ---------------------------------------------------------------------------
create or replace function public.admin_assign_role(p_target uuid, p_role_code text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_role_id uuid;
  v_old_role_code text;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('admin_roles.assign') then
    raise exception 'forbidden: admin_roles.assign' using errcode = '42501';
  end if;
  if p_target = v_actor then
    raise exception 'tidak boleh mengubah role sendiri' using errcode = '42501';
  end if;
  if p_role_code not in ('supervisor_admin', 'staff_admin') then
    raise exception 'role % tidak bisa ditetapkan lewat fungsi ini', p_role_code using errcode = '22023';
  end if;

  select r.id into v_role_id from public.admin_roles r where r.code = p_role_code and r.is_active;
  if v_role_id is null then
    raise exception 'role % tidak ditemukan atau nonaktif', p_role_code using errcode = '22023';
  end if;

  -- Target harus akun auth yang ada.
  if not exists (select 1 from auth.users u where u.id = p_target) then
    raise exception 'akun target tidak ditemukan' using errcode = '22023';
  end if;

  -- Role master tidak boleh diturunkan lewat fungsi ini (lihat admin_set_active untuk perlindungan).
  select r.code into v_old_role_code
  from public.admin_user_roles ur
  join public.admin_roles r on r.id = ur.role_id
  where ur.user_id = p_target and ur.is_active;

  if v_old_role_code = 'master_admin' then
    if not exists (
      select 1
      from public.admin_user_roles ur
      join public.admin_roles r on r.id = ur.role_id
      where r.code = 'master_admin' and ur.is_active and ur.user_id <> p_target
    ) then
      raise exception 'tidak boleh menurunkan Master Admin terakhir' using errcode = '42501';
    end if;
  end if;

  update public.admin_user_roles
     set is_active = false
   where user_id = p_target and is_active;

  insert into public.admin_user_roles (user_id, role_id, assigned_by, is_active)
  values (p_target, v_role_id, v_actor, true);

  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, target_role_id, entity_type)
  values (v_actor, 'admin.role_assigned', p_target, v_role_id, 'admin_user_roles');
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_active(target, is_active)
-- Menonaktifkan atau mengaktifkan admin. Data bisnis dan audit tidak dihapus.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_active(p_target uuid, p_active boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_is_master boolean;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('admin_users.deactivate') then
    raise exception 'forbidden: admin_users.deactivate' using errcode = '42501';
  end if;
  if p_target = v_actor then
    raise exception 'tidak boleh menonaktifkan diri sendiri' using errcode = '42501';
  end if;

  select exists (
    select 1
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    where ur.user_id = p_target and ur.is_active and r.code = 'master_admin'
  ) into v_is_master;

  -- Master Admin aktif terakhir tidak boleh dinonaktifkan.
  if v_is_master and not p_active then
    if not exists (
      select 1
      from public.admin_user_roles ur
      join public.admin_roles r on r.id = ur.role_id
      where r.code = 'master_admin' and ur.is_active and ur.user_id <> p_target
    ) then
      raise exception 'tidak boleh menonaktifkan Master Admin terakhir' using errcode = '42501';
    end if;
  end if;

  update public.admin_user_roles
     set is_active = p_active
   where user_id = p_target
     and is_active <> p_active;

  insert into public.admin_audit_logs (actor_user_id, action, target_user_id, entity_type)
  values (v_actor, case when p_active then 'admin.reactivated' else 'admin.deactivated' end, p_target, 'admin_user_roles');
end;
$$;

-- ---------------------------------------------------------------------------
-- admin_set_role_permission(role_code, permission_code, grant)
-- Hanya untuk supervisor_admin dan staff_admin. Role master dilindungi sistem.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_role_permission(p_role_code text, p_permission_code text, p_grant boolean)
returns void
language plpgsql
security definer
set search_path = ''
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
  if p_role_code not in ('supervisor_admin', 'staff_admin') then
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
    delete from public.admin_role_permissions
     where role_id = v_role_id and permission_id = v_perm_id;
  end if;

  insert into public.admin_permission_change_logs (actor_user_id, role_id, permission_id, change_type)
  values (v_actor, v_role_id, v_perm_id, case when p_grant then 'grant' else 'revoke' end);

  insert into public.admin_audit_logs (actor_user_id, action, target_role_id, permission_code, entity_type)
  values (v_actor, case when p_grant then 'permission.granted' else 'permission.revoked' end, v_role_id, p_permission_code, 'admin_role_permissions');
end;
$$;

-- Hanya authenticated yang boleh mengeksekusi. Anon dan public ditutup.
revoke all on function public.admin_my_permissions() from public, anon;
revoke all on function public.admin_assign_role(uuid, text) from public, anon;
revoke all on function public.admin_set_active(uuid, boolean) from public, anon;
revoke all on function public.admin_set_role_permission(text, text, boolean) from public, anon;
grant execute on function public.admin_my_permissions() to authenticated;
grant execute on function public.admin_assign_role(uuid, text) to authenticated;
grant execute on function public.admin_set_active(uuid, boolean) to authenticated;
grant execute on function public.admin_set_role_permission(text, text, boolean) to authenticated;
