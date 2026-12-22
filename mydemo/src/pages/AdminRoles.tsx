import { useCallback, useEffect, useState } from 'react';
import { AdminAccounts } from '../components/AdminAccounts';
import { PermissionMatrix, type Permission } from '../components/PermissionMatrix';
import { ErrorLine } from '../components/ui';
import { ROLES, type AdminAccount } from '../lib/admins';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { BrandLoader } from '../components/BrandLoader';

// Daftar admin (dikelola Master Admin) dan matriks permission per role.
// Pemeriksaan di sini hanya untuk tampilan; aturannya ada di database (migrasi 1400).
export function AdminRoles() {
  const { can, session } = useAuth();
  const canViewPerm = can('admin_permissions.view');
  const [admins, setAdmins] = useState<AdminAccount[] | null>(null);
  const [perms, setPerms] = useState<Permission[]>([]);
  const [granted, setGranted] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!supabase) return;
    const a = await supabase.rpc('admin_accounts');
    if (a.error) return setError(a.error.message);
    setAdmins((a.data ?? []) as AdminAccount[]);
    if (canViewPerm) {
      const [p, r, g] = await Promise.all([
        supabase.from('admin_permissions').select('id,code,module,description').order('module').order('action'),
        supabase.from('admin_roles').select('id,code'),
        supabase.from('admin_role_permissions').select('role_id,permission_id'),
      ]);
      const first = p.error ?? r.error ?? g.error;
      if (first) return setError(first.message);
      const rows = (p.data ?? []) as Permission[];
      const permission = new Map(rows.map((x) => [x.id, x.code]));
      const role = new Map((r.data ?? []).map((x) => [x.id as string, x.code as string]));
      setPerms(rows);
      setGranted(new Set((g.data ?? []).map((x) => `${role.get(x.role_id)}:${permission.get(x.permission_id)}`)));
    }
    setError(null);
  }, [canViewPerm]);
  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-bold">Admin & role</h1>
      <ErrorLine message={error} />
      {!admins && !error && <BrandLoader label="Memuat admin…" />}
      {admins && <AdminAccounts admins={admins} myId={session?.user.id} onChanged={load} />}
      {perms.length > 0 && <PermissionMatrix perms={perms} roles={ROLES} granted={granted} editable={can('admin_permissions.manage')} onChanged={load} />}
    </section>
  );
}
