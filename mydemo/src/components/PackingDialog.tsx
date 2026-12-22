import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { formatDate } from '../lib/format';
import { supabase } from '../lib/supabase';
import { btn, btnPrimary, ErrorLine, input, Labeled, Modal } from './ui';
import { appPath } from '../seo/site';
import { BrandLoader, Spinner } from './BrandLoader';

// Batch packing satu pesanan: buat, ubah, hapus, cetak. Sisa dihitung ulang dan dikunci di database.

interface Item {
  id: string;
  line_no: number;
  product_name_snapshot: string;
  variant_name_snapshot: string | null;
  quantity: number;
}
interface Batch {
  id: string;
  batch_no: number;
  packed_by: string;
  notes: string | null;
  created_at: string;
  packing_batch_items: Array<{ order_item_id: string; quantity_packed: number }>;
}

export function PackingDialog({
  orderId,
  number,
  canEdit,
  onClose,
  onChanged,
}: {
  orderId: string;
  number: string;
  canEdit: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const [items, setItems] = useState<Item[]>([]);
  const [batches, setBatches] = useState<Batch[] | null>(null);
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<Batch | null>(null);
  const [qty, setQty] = useState<Record<string, string>>({});
  const [packedBy, setPackedBy] = useState('');
  const [notes, setNotes] = useState('');
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const key = useRef(crypto.randomUUID());

  const packed = (itemId: string, list: Batch[], except?: string) =>
    list
      .filter((b) => b.id !== except)
      .flatMap((b) => b.packing_batch_items)
      .filter((i) => i.order_item_id === itemId)
      .reduce((s, i) => s + i.quantity_packed, 0);

  const startNew = useCallback((list: Item[], done: Batch[]) => {
    setEditing(null);
    setQty(Object.fromEntries(list.map((i) => [i.id, String(i.quantity - packed(i.id, done))])));
    setPackedBy(done.at(-1)?.packed_by ?? '');
    setNotes('');
    key.current = crypto.randomUUID();
  }, []);

  const load = useCallback(async () => {
    if (!supabase) return;
    const [o, b] = await Promise.all([
      supabase.from('orders').select('status,order_items(id,line_no,product_name_snapshot,variant_name_snapshot,quantity)').eq('id', orderId).single(),
      supabase.from('packing_batches').select('id,batch_no,packed_by,notes,created_at,packing_batch_items(order_item_id,quantity_packed)').eq('order_id', orderId).order('batch_no'),
    ]);
    const e = o.error ?? b.error;
    if (e) {
      setError(e.message);
      return;
    }
    const list = [...(o.data!.order_items as Item[])].sort((x, y) => x.line_no - y.line_no);
    setStatus(o.data!.status);
    setItems(list);
    setBatches(b.data as Batch[]);
    startNew(list, b.data as Batch[]);
  }, [orderId, startNew]);

  useEffect(() => {
    void load();
  }, [load]);

  if (!supabase) return null;
  const db = supabase;
  const done = batches ?? [];
  const remaining = items.reduce((s, i) => s + i.quantity - packed(i.id, done), 0);
  const canCreate = canEdit && ['quot/unpaid', 'pending', 'paid', 'Partial/Batch packed'].includes(status);
  const canChange = canEdit && ['Partial/Batch packed', 'packed'].includes(status);

  async function finish(result: { error: { message: string } | null }) {
    setBusy(false);
    setConfirmDelete(null);
    setError(result.error?.message ?? null);
    if (result.error) return;
    onChanged();
    await load();
  }
  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    await finish(
      await db.rpc('save_packing_batch', {
        p_idempotency_key: key.current,
        p_order_id: orderId,
        p_batch_id: editing?.id ?? null,
        p_packed_by: packedBy,
        p_notes: notes,
        p_items: items.map((i) => ({ order_item_id: i.id, quantity: Number(qty[i.id]) || 0 })).filter((i) => i.quantity > 0),
      }),
    );
  }

  return (
    <Modal title={`Packing ${number}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <ErrorLine message={error} />
        {!batches && !error && <BrandLoader label="Memuat…" />}

        {batches && (canCreate || editing) && (
          <form onSubmit={onSubmit} className="flex flex-col gap-4">
            <h3 className="font-semibold">{editing ? `Ubah batch #${editing.batch_no}` : 'Buat batch baru'}</h3>
            <ul className="flex flex-col divide-y-2 divide-ink/10">
              {items.map((i) => {
                const name = `${i.product_name_snapshot}${i.variant_name_snapshot ? ` / ${i.variant_name_snapshot}` : ''}`;
                const rest = i.quantity - packed(i.id, done, editing?.id);
                return (
                  <li key={i.id} className="flex items-center justify-between gap-4 py-2">
                    <div className="min-w-0 text-sm">
                      <p className="break-words font-semibold">{name}</p>
                      <p className="text-ink-muted">
                        Dipesan {i.quantity} · sudah dikemas {i.quantity - rest} · sisa {rest}
                      </p>
                    </div>
                    <input
                      type="number"
                      min={0}
                      max={rest}
                      step={1}
                      disabled={rest === 0}
                      aria-label={`Jumlah dikemas ${name}`}
                      value={qty[i.id] ?? ''}
                      onChange={(e) => setQty({ ...qty, [i.id]: e.target.value })}
                      className={`${input} w-20! shrink-0 text-center font-mono`}
                    />
                  </li>
                );
              })}
            </ul>
            <Labeled label="Dikemas oleh">
              <input required minLength={2} value={packedBy} onChange={(e) => setPackedBy(e.target.value)} className={input} />
            </Labeled>
            <Labeled label="Catatan batch (opsional)">
              <input value={notes} onChange={(e) => setNotes(e.target.value)} className={input} />
            </Labeled>
            <div className="flex gap-2">
              <button type="submit" disabled={busy} className={`${btnPrimary}`}>
                {busy && <Spinner />}
                {busy ? 'Menyimpan…' : 'Simpan batch'}
              </button>
              {editing && (
                <button type="button" onClick={() => startNew(items, done)} className={`${btn}`}>
                  Batal
                </button>
              )}
            </div>
          </form>
        )}

        {batches && (
          <section className="flex flex-col gap-2">
            <h3 className="font-semibold">Riwayat batch{done.length > 0 && ` (sisa ${remaining} barang)`}</h3>
            {done.length === 0 && <p className="text-sm text-ink-muted">Belum ada batch.</p>}
            {done.map((b) => (
              <div key={b.id} className="rounded-2xl border border-line bg-cream flex flex-col gap-2 p-4 text-sm">
                <p>
                  <strong>Batch #{b.batch_no}</strong> · {b.packing_batch_items.reduce((s, i) => s + i.quantity_packed, 0)} barang · {b.packed_by} · {formatDate(b.created_at)}
                </p>
                {b.notes && <p className="break-words">{b.notes}</p>}
                <div className="flex flex-wrap gap-2">
                  <a href={appPath(`/admin/cetak/batch?ids=${orderId}&batch=${b.id}`)} target="_blank" rel="noreferrer" className={`${btn}`}>
                    Cetak
                  </a>
                  {canChange && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEditing(b);
                          setQty(Object.fromEntries(b.packing_batch_items.map((i) => [i.order_item_id, String(i.quantity_packed)])));
                          setPackedBy(b.packed_by);
                          setNotes(b.notes ?? '');
                        }}
                        className={`${btn}`}
                      >
                        Ubah
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => {
                          if (confirmDelete !== b.id) return setConfirmDelete(b.id);
                          setBusy(true);
                          void db.rpc('delete_packing_batch', { p_batch_id: b.id }).then(finish);
                        }}
                        className={`${btn} ${confirmDelete === b.id ? 'border-red-600 bg-gradient-to-r from-red-600 to-red-700 text-white' : 'text-red-700'}`}
                      >
                        {confirmDelete === b.id ? 'Ya, hapus batch' : 'Hapus'}
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </section>
        )}
      </div>
    </Modal>
  );
}
