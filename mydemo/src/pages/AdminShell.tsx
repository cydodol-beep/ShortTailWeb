import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router';
import { RequireAdmin } from '../app/RequireAdmin';
import { ApprovalInbox } from '../components/DiscountApprovals';
import { MODULES } from '../lib/adminModules';
import { roleLabel } from '../lib/admins';
import { useAuth } from '../lib/auth';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { AdminInvite } from './AdminInvite';
import { AdminLogin } from './AdminLogin';
import { AdminRoles } from './AdminRoles';
import { AdminCategories, AdminInventory, AdminProducts } from './AdminCatalog';
import { AdminConsignment } from './AdminConsignment';
import { AdminCustomers } from './AdminCustomers';
import { AdminOrders } from './AdminOrders';
import { AdminPets } from './AdminPets';
import { AdminPos } from './AdminPos';
import { AdminShipping, AdminStoreSettings } from './AdminStore';
import { BrandLoader } from '../components/BrandLoader';
import { btn } from '../components/ui';

const AdminPrint = lazy(() => import('./AdminPrint'));

// Halaman modul yang sudah dibangun. Modul lain tetap placeholder.
const PAGES: Record<string, ComponentType> = {
  kasir: AdminPos,
  pesanan: AdminOrders,
  produk: AdminProducts,
  konsinyasi: AdminConsignment,
  kategori: AdminCategories,
  stok: AdminInventory,
  pelanggan: AdminCustomers,
  anabul: AdminPets,
  pengaturan: AdminStoreSettings,
  pengiriman: AdminShipping,
};

export function AdminShell() {
  return (
    <Routes>
      <Route index element={<Navigate to="/admin/beranda" replace />} />
      <Route path="login" element={<AdminLogin />} />
      <Route path="undangan" element={<AdminInvite />} />
      <Route
        path="cetak/:jenis"
        element={
          <RequireAdmin>
            <Suspense fallback={<BrandLoader label="Memuat dokumen…" />}>
              <AdminPrint />
            </Suspense>
          </RequireAdmin>
        }
      />
      <Route
        element={
          <RequireAdmin>
            <AdminLayout />
          </RequireAdmin>
        }
      >
        <Route path="beranda" element={<Overview />} />
        {MODULES.map((m) => (
          <Route
            key={m.path}
            path={m.path}
            element={
              m.path === 'admin-roles' ? (
                <AdminRolesGate />
              ) : PAGES[m.path] ? (
                <PageGate permission={m.permission} Page={PAGES[m.path]} label={m.label} />
              ) : (
                <ModuleGate label={m.label} permission={m.permission} />
              )
            }
          />
        ))}
        <Route path="*" element={<Navigate to="/admin/beranda" replace />} />
      </Route>
    </Routes>
  );
}

function AdminLayout() {
  const { can, signOut } = useAuth();
  const visible = MODULES.filter((m) => can(m.permission));

  return (
    <div className="min-h-dvh aurora text-ink">
      <Seo title="Admin" description="Area administrasi ShortTail.id." path="/admin" noindex />
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-line bg-white/80 px-4 py-2 md:px-6">
        <span className="flex items-center gap-2 text-xl font-bold text-green-deep">
          <span aria-hidden="true" className="grid size-8 place-items-center rounded-full bg-gradient-to-br from-green to-green-deep text-xs text-on-green">ST</span>
          Admin POS
        </span>
        <div className="flex min-w-0 flex-wrap items-center gap-4">
          <ApprovalInbox />
          <div className="flex min-w-0 items-center gap-4 rounded-full border border-line bg-white py-0 pl-2 pr-0">
            <CurrentAccount />
            <button type="button" onClick={() => void signOut()} className={`${btn} shrink-0`}>
              Keluar
            </button>
          </div>
        </div>
      </header>
      <div className="flex flex-col md:flex-row">
        <nav aria-label="Menu admin" className="flex gap-2 overflow-x-auto border-b border-line bg-white/60 p-4 md:w-56 md:flex-col md:border-b-0 md:border-r">
          <NavItem to="/admin/beranda" label="Beranda" />
          {visible.map((m) => (
            <NavItem key={m.path} to={`/admin/${m.path}`} label={m.label} />
          ))}
        </nav>
        <main className="min-w-0 flex-1 p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

/** Akun yang sedang masuk: nama, role, dan email. */
function CurrentAccount() {
  const { session } = useAuth();
  const id = session?.user.id;
  const email = session?.user.email ?? '';
  const [info, setInfo] = useState<{ id: string; name: string | null; role: string | null } | null>(null);
  useEffect(() => {
    if (!supabase || !id) return;
    let active = true;
    void Promise.all([
      supabase.from('profiles').select('display_name').eq('id', id).maybeSingle(),
      supabase.from('admin_user_roles').select('admin_roles(code)').eq('user_id', id).eq('is_active', true).maybeSingle(),
    ]).then(([p, r]) => {
      const role = (r.data as { admin_roles: { code: string } | null } | null)?.admin_roles?.code;
      if (active) setInfo({ id, name: (p.data as { display_name: string | null } | null)?.display_name ?? null, role: role ? roleLabel(role) : null });
    });
    return () => {
      active = false;
    };
  }, [id]);
  // Jangan sempat menampilkan nama akun sebelumnya setelah berganti akun.
  const mine = info?.id === id ? info : null;
  const name = mine?.name || email;
  return (
    <div aria-label="Akun yang sedang masuk" role="group" className="flex min-w-0 items-center gap-2 text-sm">
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-gold-soft font-bold text-gold-text">
        {name.charAt(0).toUpperCase()}
      </span>
      <span className="min-w-0 leading-tight">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="max-w-48 truncate font-bold">{name}</span>
          {mine?.role && <span className="rounded-full bg-green-soft px-2 text-xs font-semibold text-green-deep">{mine.role}</span>}
        </span>
        {mine?.name && <span className="block max-w-56 truncate text-xs text-ink-muted">{email}</span>}
      </span>
    </div>
  );
}

function NavItem({ to, label }: { to: string; label: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex min-h-12 items-center whitespace-nowrap rounded-full px-4 text-sm font-medium ${isActive ? 'bg-gradient-to-r from-green to-green-deep text-on-green' : 'text-ink hover:bg-green-soft/50'}`
      }
    >
      {label}
    </NavLink>
  );
}

function Overview() {
  return (
    <section>
      <h1 className="text-2xl font-bold">Beranda</h1>
      <p className="mt-2 text-ink-muted">Ringkasan admin akan ditambahkan pada fase modul.</p>
    </section>
  );
}

function PageGate({ permission, Page, label }: { permission: string; Page: ComponentType; label: string }) {
  const { can } = useAuth();
  if (!can(permission)) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Akses ditolak</h1>
        <p className="mt-2 text-ink-muted">Anda tidak memiliki izin untuk membuka modul {label}.</p>
      </section>
    );
  }
  return <Page />;
}

function AdminRolesGate() {
  const { can } = useAuth();
  if (!can('admin_users.view')) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Akses ditolak</h1>
        <p className="mt-2 text-ink-muted">Anda tidak memiliki izin untuk membuka modul Admin & role.</p>
      </section>
    );
  }
  return <AdminRoles />;
}

function ModuleGate({ label, permission }: { label: string; permission: string }) {
  const { can } = useAuth();
  if (!can(permission)) {
    return (
      <section>
        <h1 className="text-2xl font-bold">Akses ditolak</h1>
        <p className="mt-2 text-ink-muted">Anda tidak memiliki izin untuk membuka modul {label}.</p>
      </section>
    );
  }
  return (
    <section>
      <h1 className="text-2xl font-bold">{label}</h1>
      <p className="mt-2 text-ink-muted">Modul ini akan dibangun pada fase berikutnya.</p>
    </section>
  );
}
