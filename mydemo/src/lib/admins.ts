import { supabase } from './supabase';
import { appPath } from '../seo/site';

export interface AdminAccount {
  user_id: string;
  email: string;
  name: string | null;
  role_code: string;
  is_active: boolean;
}

/** Role yang bisa diberikan Master Admin, sesuai urutan tampil. */
export const ROLES = [
  { code: 'supervisor_admin', label: 'Supervisor' },
  { code: 'staff_cashier', label: 'Staff Kasir' },
  { code: 'staff_pets', label: 'Staff Anabul' },
  { code: 'staff_admin', label: 'Staff Admin' },
];
export const roleLabel = (code: string) => (code === 'master_admin' ? 'Master Admin' : (ROLES.find((r) => r.code === code)?.label ?? code));

export interface AdminLink {
  token: string | null;
  type: 'invite' | 'recovery';
}
interface Reply extends Partial<AdminLink> {
  error?: string;
  exists?: boolean;
}

/** Fungsi server manage-admin. Kesalahan dikembalikan di `error`, tidak dilempar. */
export async function manageAdmin(body: Record<string, unknown>): Promise<Reply> {
  if (!supabase) return { error: 'Supabase belum dikonfigurasi.' };
  const { data, error } = await supabase.functions.invoke<Reply>('manage-admin', { body });
  if (!error) return data ?? {};
  const res = (error as { context?: unknown }).context;
  const reply = res instanceof Response ? ((await res.json().catch(() => null)) as Reply | null) : null;
  if (reply?.error) return reply;
  return { error: 'Server pengelola admin belum bisa dihubungi. Pastikan fungsi manage-admin sudah dipasang, lalu coba lagi.' };
}

/** Token ada di belakang #, jadi tidak ikut terkirim ke server atau tercatat di log hosting. */
export const adminLinkUrl = (link: AdminLink) => `${window.location.origin}${appPath('/admin/undangan')}#token=${encodeURIComponent(link.token ?? '')}&type=${link.type}`;
