import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useAuth } from '../lib/auth';
import { formatRupiah } from '../lib/format';
import { supabase } from '../lib/supabase';
import { btn, btnDanger, btnPrimary, ErrorLine, input, Labeled, Modal } from './ui';
import { Spinner } from './BrandLoader';
import { AdminIcon } from './AdminIcons';

// Persetujuan diskon besar (migrasi 0800). Kasir meminta dari keranjang; supervisor memutuskan dari
// halaman admin mana pun. Database yang menegakkan aturannya saat checkout.

interface Approval {
  id: string;
  requester_name: string | null;
  subtotal: number;
  discount_amount: number;
  cart_summary: string;
  reason: string;
  status: 'pending' | 'approved' | 'rejected' | 'cancelled';
  created_at: string;
}

const percent = (discount: number, subtotal: number) =>
  `${(subtotal ? (discount / subtotal) * 100 : 0).toLocaleString('id-ID', { maximumFractionDigits: 2 })}%`;

/** Tombol di kepala halaman admin. Hanya untuk yang berhak menyetujui. */
export function ApprovalInbox() {
  const { can } = useAuth();
  const allowed = can('orders.approve_discount');
  const [list, setList] = useState<Approval[]>([]);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!supabase) return;
    const { data } = await supabase
      .from('discount_approvals')
      .select('id,requester_name,subtotal,discount_amount,cart_summary,reason,status,created_at')
      .eq('status', 'pending')
      .gte('created_at', new Date(Date.now() - 12 * 3_600_000).toISOString())
      .order('created_at');
    if (data) setList(data as Approval[]);
  }, []);

  useEffect(() => {
    if (!allowed) return;
    void load();
    const timer = setInterval(() => {
      if (!document.hidden) void load();
    }, 15_000);
    return () => clearInterval(timer);
  }, [allowed, load]);

  if (!allowed || !supabase) return null;
  const db = supabase;

  async function decide(id: string, approve: boolean) {
    setBusy(true);
    const { error: e } = await db.rpc('decide_discount_approval', { p_id: id, p_approve: approve });
    setBusy(false);
    setError(e?.message ?? null);
    await load();
  }

  return (
    <>
      {/* Di ponsel hanya ikon dan angka; nama lengkap tetap dibaca pembaca layar. */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Persetujuan diskon${list.length > 0 ? `, ${list.length} permintaan` : ''}`}
        className={`${btn} min-w-12 px-0 md:px-4 ${list.length ? 'border-green bg-gradient-to-r from-green to-green-deep text-on-green' : ''}`}
      >
        <AdminIcon name="approval" className="size-5 md:hidden" />
        <span className="hidden md:inline">Persetujuan diskon</span>
        {list.length > 0 && <span className="tabular-nums">{list.length}</span>}
      </button>
      {open && (
        <Modal title="Persetujuan diskon" onClose={() => setOpen(false)}>
          <div className="flex flex-col gap-4">
            <ErrorLine message={error} />
            {list.length === 0 && <p className="text-sm">Tidak ada permintaan.</p>}
            {list.map((a) => (
              <div key={a.id} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4 text-sm">
                <p>
                  <strong className="text-base">Diskon {percent(a.discount_amount, a.subtotal)}</strong>
                  <span className="block font-mono tabular-nums">
                    {formatRupiah(a.discount_amount)} dari {formatRupiah(a.subtotal)}
                  </span>
                </p>
                <p className="break-words">{a.cart_summary}</p>
                <p className="break-words">
                  Alasan: {a.reason}
                  <span className="block text-ink-muted">Diminta oleh {a.requester_name ?? 'kasir'}</span>
                </p>
                <div className="flex gap-2">
                  <button type="button" disabled={busy} onClick={() => void decide(a.id, true)} className={`${btnPrimary}`}>
                    Setujui
                  </button>
                  <button type="button" disabled={busy} onClick={() => void decide(a.id, false)} className={`${btnDanger}`}>
                    Tolak
                  </button>
                </div>
              </div>
            ))}
          </div>
        </Modal>
      )}
    </>
  );
}

/** Kotak di ringkasan kasir. Memanggil onApproved(id) saat supervisor menyetujui keranjang ini. */
export function ApprovalRequest({
  subtotal,
  discount,
  limit,
  summary,
  onApproved,
}: {
  subtotal: number;
  discount: number;
  limit: number;
  summary: string;
  onApproved: (id: string | null) => void;
}) {
  const [request, setRequest] = useState<{ id: string; subtotal: number; discount: number; status: Approval['status'] } | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Persetujuan hanya berlaku untuk nilai barang yang sama dan diskon yang tidak lebih besar.
  const matches = request !== null && request.subtotal === subtotal && discount <= request.discount;
  const approved = matches && request.status === 'approved';
  const pendingId = request?.status === 'pending' ? request.id : null;

  useEffect(() => {
    onApproved(approved ? request!.id : null);
  }, [approved, request, onApproved]);

  useEffect(() => {
    if (!supabase || !pendingId) return;
    const db = supabase;
    const timer = setInterval(() => {
      void db
        .from('discount_approvals')
        .select('status')
        .eq('id', pendingId)
        .single()
        .then(({ data }) => {
          if (data) setRequest((r) => (r?.id === pendingId && r.status !== data.status ? { ...r, status: data.status } : r));
        });
    }, 3000);
    return () => clearInterval(timer);
  }, [pendingId]);

  async function onAsk(event: FormEvent) {
    event.preventDefault();
    if (!supabase) return;
    setBusy(true);
    const { data, error: e } = await supabase.rpc('request_discount_approval', {
      p_subtotal: subtotal,
      p_discount_amount: discount,
      p_cart_summary: summary,
      p_reason: reason,
    });
    setBusy(false);
    setError(e?.message ?? null);
    if (!e) setRequest({ id: data as string, subtotal, discount, status: 'pending' });
  }

  if (approved) return <p className="rounded-lg border border-line bg-green-soft p-4 text-sm font-semibold">Diskon disetujui supervisor.</p>;
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-line bg-gold-soft p-4 text-sm">
      <p>
        Diskon {percent(discount, subtotal)} melebihi batas {limit}%, jadi perlu persetujuan supervisor.
      </p>
      {matches && request.status === 'pending' ? (
        <p role="status" className="font-semibold">
          Menunggu supervisor…
        </p>
      ) : (
        <form onSubmit={onAsk} className="flex flex-col gap-2">
          {matches && request.status === 'rejected' && <p className="font-semibold">Permintaan ditolak supervisor.</p>}
          {request && !matches && <p>Keranjang berubah, jadi perlu persetujuan baru.</p>}
          <Labeled label="Alasan diskon">
            <input required minLength={3} maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)} className={input} />
          </Labeled>
          <button type="submit" disabled={busy} className={`${btn}`}>
            {busy && <Spinner />}
            {busy ? 'Mengirim…' : 'Minta persetujuan'}
          </button>
          <ErrorLine message={error} />
        </form>
      )}
    </div>
  );
}
