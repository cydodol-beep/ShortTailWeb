import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { AdminIcon, type AdminIconName } from '../components/AdminIcons';
import { btn, card, PageTitle } from '../components/ui';
import { useAuth } from '../lib/auth';
import { sumCounts, todayRangeWib, UNPAID_STATUSES } from '../lib/overview';
import { supabase } from '../lib/supabase';

// Beranda admin: ringkasan dari RPC yang sudah ada. Database tetap yang menegakkan izin;
// blok di sini hanya disembunyikan supaya admin tidak melihat menu yang tidak bisa dipakai.

type CountRow = { status_name: string; order_count: number | string };
type LowItem = { item_name: string; item_stock: number };
type Load<T> = { status: 'loading' } | { status: 'error' } | { status: 'ok'; data: T };

/** Ambil data satu blok. Gagal di satu blok tidak memengaruhi blok lain. */
function useBlock<T>(enabled: boolean, load: () => Promise<T>) {
  const [state, setState] = useState<Load<T>>({ status: 'loading' });
  const run = useCallback(() => {
    if (!enabled) return () => {};
    let active = true;
    setState({ status: 'loading' });
    load().then(
      (data) => active && setState({ status: 'ok', data }),
      () => active && setState({ status: 'error' }),
    );
    return () => {
      active = false;
    };
  }, [enabled, load]);
  useEffect(run, [run]);
  return { state, retry: run };
}

async function rpc<T>(name: string, args: Record<string, unknown>): Promise<T> {
  if (!supabase) throw new Error('offline');
  const { data, error } = await supabase.rpc(name, args);
  if (error) throw error;
  return data as T;
}

const loadToday = () => {
  const { from, to } = todayRangeWib(new Date());
  return rpc<CountRow[]>('order_status_counts', { p_from: from, p_to: to }).then((rows) => sumCounts(rows));
};
const loadUnpaid = () => rpc<CountRow[]>('order_status_counts', {}).then((rows) => sumCounts(rows, UNPAID_STATUSES));
const loadLowStock = () => rpc<LowItem[]>('low_stock_items', { p_threshold: 5 });

export function AdminOverview() {
  const { can } = useAuth();
  const orders = can('orders.view');
  const inventory = can('inventory.view');
  const today = useBlock(orders, loadToday);
  const unpaid = useBlock(orders, loadUnpaid);
  const low = useBlock(inventory, loadLowStock);

  const all: { to: string; label: string; icon: AdminIconName; show: boolean }[] = [
    { to: '/admin/kasir', label: 'Buka Kasir', icon: 'kasir', show: can('pos.access') },
    { to: '/admin/produk', label: 'Produk', icon: 'produk', show: can('products.view') },
    { to: '/admin/pelanggan', label: 'Pelanggan', icon: 'pelanggan', show: can('customers.view') },
  ];
  const shortcuts = all.filter((s) => s.show);
  const date = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' }).format(new Date());

  return (
    <section className="flex flex-col gap-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <PageTitle>Beranda</PageTitle>
        <p className="text-sm text-ink-muted">{date}</p>
      </div>

      {!orders && !inventory && shortcuts.length === 0 ? (
        <p className="text-ink-muted">Belum ada menu untuk akun Anda. Hubungi Master Admin.</p>
      ) : (
        <>
          {(orders || inventory) && (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {orders && (
                <Stat title="Pesanan hari ini" state={today.state} onRetry={today.retry} link={{ to: '/admin/pesanan', label: 'Lihat pesanan' }}>
                  {(n) => <Figure value={n} />}
                </Stat>
              )}
              {orders && (
                <Stat title="Belum lunas" state={unpaid.state} onRetry={unpaid.retry} link={{ to: '/admin/pesanan', label: 'Lihat pesanan' }}>
                  {(n) => <Figure value={n} />}
                </Stat>
              )}
              {inventory && (
                <Stat title="Stok rendah" state={low.state} onRetry={low.retry} link={{ to: '/admin/stok', label: 'Lihat stok' }}>
                  {(items) => (
                    <>
                      <Figure value={items.length} unit="barang" />
                      {items.length > 0 && (
                        <ul className="flex flex-col gap-2 text-sm">
                          {items.slice(0, 5).map((it, i) => (
                            <li key={i} className="flex justify-between gap-2">
                              <span className="truncate">{it.item_name}</span>
                              <span className="shrink-0 font-mono tabular-nums text-ink-muted">{it.item_stock}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </>
                  )}
                </Stat>
              )}
            </div>
          )}
          {shortcuts.length > 0 && (
            <nav aria-label="Pintasan" className="flex flex-wrap gap-2">
              {shortcuts.map((s) => (
                <Link key={s.to} to={s.to} className={btn}>
                  <AdminIcon name={s.icon} />
                  {s.label}
                </Link>
              ))}
            </nav>
          )}
        </>
      )}
    </section>
  );
}

function Figure({ value, unit }: { value: number; unit?: string }) {
  return (
    <p className="font-mono text-3xl font-bold tabular-nums text-green-deep">
      {value.toLocaleString('id-ID')}
      {unit && <span className="ml-2 font-sans text-sm font-medium text-ink-muted">{unit}</span>}
    </p>
  );
}

function Stat<T>({
  title,
  state,
  onRetry,
  link,
  children,
}: {
  title: string;
  state: Load<T>;
  onRetry: () => void;
  link: { to: string; label: string };
  children: (data: T) => ReactNode;
}) {
  // Tombol Coba lagi hilang saat memuat ulang; fokus dipindah ke judul blok supaya pengguna keyboard tidak terlempar ke awal halaman.
  const heading = useRef<HTMLHeadingElement>(null);
  return (
    <div className={`${card} flex flex-col gap-2`} aria-busy={state.status === 'loading'}>
      <h2 ref={heading} tabIndex={-1} className="text-sm font-semibold text-ink-muted">
        {title}
      </h2>
      {state.status === 'loading' && <p className="font-mono text-3xl font-bold text-ink-muted">–</p>}
      {state.status === 'error' && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-red-800">
            Data belum bisa dimuat.
          </p>
          <button
            type="button"
            onClick={() => {
              heading.current?.focus();
              onRetry();
            }}
            className={btn}
          >
            Coba lagi
          </button>
        </div>
      )}
      {state.status === 'ok' && children(state.data)}
      <Link to={link.to} className="mt-auto inline-flex min-h-12 items-center text-sm font-semibold text-green-deep underline hover:no-underline">
        {link.label}
      </Link>
    </div>
  );
}
