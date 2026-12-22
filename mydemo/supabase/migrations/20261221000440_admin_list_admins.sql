-- =============================================================================
-- ShortTail.id — 20261221000440_admin_list_admins.sql
-- STATUS: DRAFT. Untuk Admin Management UI.
-- Daftar admin butuh email dari auth.users, yang tidak bisa dibaca klien.
-- Fungsi ini hanya mengembalikan admin yang punya admin_users.view.
-- Idempotent.
-- =============================================================================

create or replace function public.admin_list_admins()
returns table (
  user_id uuid,
  email text,
  role_code text,
  is_active boolean,
  assigned_at timestamptz
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('admin_users.view') then
    raise exception 'forbidden: admin_users.view' using errcode = '42501';
  end if;

  return query
    select ur.user_id, u.email::text, r.code::text, ur.is_active, ur.assigned_at
    from public.admin_user_roles ur
    join public.admin_roles r on r.id = ur.role_id
    join auth.users u on u.id = ur.user_id
    order by ur.is_active desc, r.code, u.email;
end;
$$;

revoke all on function public.admin_list_admins() from public, anon;
grant execute on function public.admin_list_admins() to authenticated;
