import { useEffect, useRef, useState } from 'react';
import { useParams, useSearchParams } from 'react-router';
import QRCode from 'qrcode';
import { PagedDocument, PAPER } from '../components/PagedDocument';
import { packingDocument, receiptDocument, type DocumentParts, type PackOrder } from '../components/documents';
import { btn, btnPrimary, ErrorLine } from '../components/ui';
import { useAuth } from '../lib/auth';
import { isSameRecipient } from '../lib/format';
import { fetchReceipt, receiptUrl } from '../lib/receipt';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { BrandLoader, Spinner } from '../components/BrandLoader';

// Dokumen termal 100x150 mm: /admin/cetak/{invoice|packing|gabungan|batch}?ids=...&batch=...
// Halaman ini tanpa navigasi admin supaya yang tercetak hanya dokumennya.

interface Loaded {
  parts: DocumentParts;
  filename: string;
  perPage: number | null;
  warning?: string;
}
interface OrderRow {
  id: string;
  custom_order_id: string;
  created_at: string;
  status: string;
  recipient_name: string | null;
  recipient_phone: string | null;
  recipient_address: string | null;
  recipient_city: string | null;
  recipient_province: string | null;
  shipping_mode: string;
  shipping_method_name: string | null;
  notes: string | null;
  order_items: Array<{
    id: string;
    line_no: number;
    product_name_snapshot: string;
    variant_name_snapshot: string | null;
    sku_snapshot: string | null;
    quantity: number;
  }>;
}

async function loadInvoice(id: string): Promise<Loaded> {
  const [receipt, qr] = await Promise.all([fetchReceipt(id), QRCode.toDataURL(receiptUrl(id), { margin: 1, width: 300 })]);
  if (!receipt) throw new Error('Pesanan tidak ditemukan.');
  return {
    parts: receiptDocument(receipt, 'Invoice', qr, true),
    filename: `Invoice-${receipt.number}`,
    perPage: receipt.store.items_per_page,
  };
}

async function loadPacking(kind: string, ids: string[], batchId: string | null): Promise<Loaded> {
  const db = supabase!;
  const [orders, settings, batch] = await Promise.all([
    db.from('orders').select('*,order_items(*)').in('id', ids),
    db.rpc('admin_store_settings'),
    kind === 'batch'
      ? db.from('packing_batches').select('*,packing_batch_items(order_item_id,quantity_packed)').eq('id', batchId ?? '').eq('order_id', ids[0]).single()
      : null,
  ]);
  const e = orders.error ?? settings.error ?? batch?.error;
  if (e) throw new Error(e.message);
  const store = settings.data as { store_name: string; print_items_per_page: number | null } | null;
  if (!store) throw new Error('Pengaturan toko tidak terbaca.');
  const rows = (orders.data as OrderRow[]).sort((a, b) => a.created_at.localeCompare(b.created_at));
  if (rows.length !== ids.length) throw new Error('Pesanan tidak ditemukan.');
  if (rows.some((o) => o.status === 'cancelled' || o.status === 'Retur')) throw new Error('Pesanan yang dibatalkan atau diretur tidak bisa dikemas.');
  if (rows.length > 1 && !isSameRecipient(rows.map((o) => ({ name: o.recipient_name, phone: o.recipient_phone })))) {
    throw new Error('Packing gabungan hanya untuk pelanggan yang sama (nama dan telepon harus cocok).');
  }

  const packed = new Map(
    ((batch?.data?.packing_batch_items ?? []) as Array<{ order_item_id: string; quantity_packed: number }>).map((i) => [i.order_item_id, i.quantity_packed]),
  );
  const pack = rows.map(
    (o): PackOrder => ({
      number: o.custom_order_id,
      created_at: o.created_at,
      name: o.recipient_name,
      phone: o.recipient_phone,
      address: [o.recipient_address, o.recipient_city, o.recipient_province].filter(Boolean).join(', '),
      shipping: o.shipping_mode === 'pickup' ? 'Ambil di toko' : `Kirim ${o.shipping_method_name ?? ''}`.trim(),
      notes: o.notes,
      items: [...o.order_items]
        .sort((a, b) => a.line_no - b.line_no)
        .filter((i) => !batch || packed.has(i.id))
        .map((i) => ({
          name: i.product_name_snapshot,
          variant: i.variant_name_snapshot,
          sku: i.sku_snapshot,
          quantity: batch ? packed.get(i.id)! : i.quantity,
          ordered: batch ? i.quantity : undefined,
        })),
    }),
  );
  const b = batch?.data;
  return {
    parts: packingDocument(pack, {
      storeName: store.store_name,
      title: 'Packing list',
      subtitle: b ? `Batch #${b.batch_no} · oleh ${b.packed_by}` : undefined,
      batchNotes: b?.notes,
    }),
    filename: `Packing-${b?.batch_code ?? (pack.length > 1 ? `gabungan-${pack[0].number}` : pack[0].number)}`,
    perPage: store.print_items_per_page ?? null,
    warning: new Set(pack.map((p) => p.address)).size > 1 ? 'Alamat pesanan-pesanan ini berbeda. Yang tercetak adalah alamat pesanan paling lama.' : undefined,
  };
}

export default function AdminPrint() {
  const { can } = useAuth();
  const { jenis = '' } = useParams();
  const [params] = useSearchParams();
  const ids = params.get('ids') ?? '';
  const batchId = params.get('batch');
  const [doc, setDoc] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const allowed = can('orders.view') || (jenis === 'invoice' && can('pos.access'));

  useEffect(() => {
    if (!supabase || !allowed) return;
    let active = true;
    setDoc(null);
    setError(null);
    const list = [...new Set(ids.split(',').filter(Boolean))];
    const job = async () => {
      if (list.length === 0 || !['invoice', 'packing', 'gabungan', 'batch'].includes(jenis)) throw new Error('Tautan dokumen tidak lengkap.');
      if (jenis !== 'gabungan' && list.length > 1) throw new Error('Dokumen ini hanya untuk satu pesanan.');
      return jenis === 'invoice' ? loadInvoice(list[0]) : loadPacking(jenis, list, batchId);
    };
    job()
      .then((d) => active && setDoc(d))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [jenis, ids, batchId, allowed]);

  async function onDownload() {
    if (!doc || !container.current) return;
    setBusy(true);
    setError(null);
    try {
      await (await import('../lib/exportDocument')).downloadPdf(container.current, doc.filename, PAPER.thermal);
    } catch {
      setError('PDF gagal dibuat. Coba tombol Cetak, lalu pilih Simpan sebagai PDF.');
    }
    setBusy(false);
  }

  return (
    <main className="aurora min-h-dvh p-4 text-ink print:min-h-0 print:bg-white print:p-0">
      <Seo title={doc?.filename ?? 'Cetak'} description="Dokumen cetak." path="/admin" noindex />
      <div className="no-print mx-auto mb-4 flex max-w-xl flex-col gap-4">
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={!doc} onClick={() => window.print()} className={btnPrimary}>
            Cetak
          </button>
          <button type="button" disabled={!doc || busy} onClick={() => void onDownload()} className={btn}>
            {busy && <Spinner />}
            {busy ? 'Membuat PDF…' : 'Unduh PDF'}
          </button>
        </div>
        <p className="text-sm">Kertas 100 × 150 mm. Di dialog cetak, pilih skala 100% dan margin Tidak ada.</p>
        {!allowed && <ErrorLine message="Anda tidak memiliki izin untuk membuka dokumen ini." />}
        <ErrorLine message={error} />
        {doc?.warning && <p className="rounded-xl border border-gold-soft bg-gold-soft/50 p-4 text-sm text-gold-text">{doc.warning}</p>}
        {allowed && !doc && !error && <BrandLoader label="Memuat dokumen…" />}
      </div>
      {doc && (
        <div ref={container} className="mx-auto max-w-[100mm] text-[10px] print:max-w-none">
          <PagedDocument paper="thermal" {...doc.parts} perPage={doc.perPage} />
        </div>
      )}
    </main>
  );
}
