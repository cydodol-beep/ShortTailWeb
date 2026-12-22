import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';
import { NavLink, Navigate, Outlet, Route, Routes } from 'react-router';
import { RequireAdmin } from '../app/RequireAdmin';
import { ApprovalInbox } from '../components/DiscountApprovals';
import { AdminIcon, hasAdminIcon } from '../components/AdminIcons';
import { groupModules, MODULES } from '../lib/adminModules';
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
import { AdminOverview } from './AdminOverview';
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
        <Route path="beranda" element={<AdminOverview />} />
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

function Brand({ className = '' }: { className?: string }) {
  return (
    <span className={`flex min-h-12 items-center gap-2 text-lg font-bold text-green-deep ${className}`}>
      <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-full bg-gradient-to-br from-green to-green-deep text-xs text-on-green">ST</span>
      <span className="hidden sm:inline md:inline">Admin POS</span>
    </span>
  );
}

function AdminLayout() {
  const { can, signOut } = useAuth();
  const groups = groupModules(MODULES.filter((m) => can(m.permission)));

  return (
    <div className="aurora min-h-dvh text-ink md:flex">
      <Seo title="Admin" description="Area administrasi ShortTail.id." path="/admin" noindex />
      {/* Layar lebar: sidebar setinggi layar, menu dikelompokkan. */}
      <aside className="hidden border-r border-line bg-white/70 md:sticky md:top-0 md:flex md:h-dvh md:w-60 md:shrink-0 md:flex-col md:overflow-y-auto">
        <div className="border-b border-line px-4 py-2">
          <Brand />
        </div>
        <nav aria-label="Menu admin" className="flex flex-col gap-2 p-4">
          <NavItem to="/admin/beranda" label="Beranda" icon="home" />
          {groups.map((g) => (
            <div key={g.group} role="group" aria-labelledby={`menu-${g.group}`} className="flex flex-col gap-2">
              <p id={`menu-${g.group}`} className="px-4 pt-4 text-xs font-semibold text-ink-muted">
                {g.group}
              </p>
              {g.items.map((m) => (
                <NavItem key={m.path} to={`/admin/${m.path}`} label={m.label} icon={m.path} />
              ))}
            </div>
          ))}
        </nav>
      </aside>
      <div className="flex min-w-0 flex-1 flex-col">
        {/* Ponsel: satu baris. Nama dan email baru tampil di layar lebar. */}
        <header className="flex items-center gap-2 border-b border-line bg-white/80 px-4 py-2 md:justify-end md:px-6">
          <Brand className="mr-auto md:hidden" />
          <ApprovalInbox />
          <div className="flex min-w-0 items-center gap-2 md:rounded-full md:border md:border-line md:bg-white md:pl-2">
            <CurrentAccount />
            <button type="button" onClick={() => void signOut()} aria-label="Keluar" className={`${btn} min-w-12 shrink-0 px-0 md:px-4`}>
              <AdminIcon name="logout" className="size-5 md:hidden" />
              <span className="hidden md:inline">Keluar</span>
            </button>
          </div>
        </header>
        <nav aria-label="Menu admin" className="flex gap-2 overflow-x-auto border-b border-line bg-white/60 p-2 md:hidden">
          <NavItem to="/admin/beranda" label="Beranda" icon="home" />
          {groups.flatMap((g) => g.items).map((m) => (
            <NavItem key={m.path} to={`/admin/${m.path}`} label={m.label} icon={m.path} />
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
      <span className="hidden min-w-0 leading-tight md:block">
        <span className="flex flex-wrap items-center gap-x-2">
          <span className="max-w-48 truncate font-bold">{name}</span>
          {mine?.role && <span className="rounded-full bg-green-soft px-2 text-xs font-semibold text-green-deep">{mine.role}</span>}
        </span>
        {mine?.name && <span className="block max-w-56 truncate text-xs text-ink-muted">{email}</span>}
      </span>
    </div>
  );
}

function NavItem({ to, label, icon }: { to: string; label: string; icon: string }) {
  return (
    <NavLink
      to={to}
      className={({ isActive }) =>
        `flex min-h-12 shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-medium ${isActive ? 'bg-gradient-to-r from-green to-green-deep text-on-green' : 'text-ink hover:bg-green-soft/50'}`
      }
    >
      {hasAdminIcon(icon) && <AdminIcon name={icon} />}
      {label}
    </NavLink>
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
