import type { ReactNode } from 'react';
import { cleanOrderNotes, formatDate, formatRupiah, maskPhone, normalizePhoneID } from '../lib/format';
import { PAYMENT_LABEL } from '../lib/orders';
import { paymentState, type Receipt } from '../lib/receipt';

// Isi dokumen (kepala, baris, kaki). Struk web, PDF A4, dan invoice termal memakai bagian yang sama,
// jadi aturan diskon dan pembayaran tidak bisa berbeda antar dokumen.

export interface DocumentParts {
  header: ReactNode;
  rows: ReactNode[];
  footer?: ReactNode;
}

const Line = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => (
  <p className={`flex justify-between gap-3 ${strong ? 'font-bold' : ''}`}>
    <span>{label}</span>
    <span className="whitespace-nowrap tabular-nums">{value}</span>
  </p>
);

const discountLabel = (i: Receipt['items'][number]) =>
  i.discount_type === 'free' ? 'FREE' : i.discount_type === 'percent' ? `−${i.discount_value}%` : `−${formatRupiah(i.discount_amount)}`;

export function ReceiptItem({ item }: { item: Receipt['items'][number] }) {
  const gross = item.price * item.quantity;
  return (
    <div className="flex justify-between gap-3 border-b border-dashed border-neutral-300 py-[0.4em]">
      <div className="min-w-0 break-words">
        <p className="font-semibold">
          {item.name}
          {item.variant && ` / ${item.variant}`}
        </p>
        <p className="tabular-nums text-neutral-600">
          {item.quantity} × {formatRupiah(item.price)}
          {item.discount_amount > 0 && <strong className="ml-2 text-black">{discountLabel(item)}</strong>}
        </p>
      </div>
      <p className="shrink-0 text-right tabular-nums">
        {item.discount_amount > 0 && <s className="block text-neutral-500">{formatRupiah(gross)}</s>}
        <strong>{item.discount_type === 'free' ? 'FREE' : formatRupiah(item.line_total)}</strong>
      </p>
    </div>
  );
}

export function ReceiptTotals({ r }: { r: Receipt }) {
  return (
    <div className="flex flex-col gap-[0.2em] pt-[0.5em]">
      <Line label="Subtotal" value={formatRupiah(r.subtotal)} />
      {r.item_discount > 0 && <Line label="Diskon item" value={formatRupiah(-r.item_discount)} />}
      {r.global_discount > 0 && <Line label={`Diskon ${r.tiers.map((t) => `${t}%`).join(' + ')}`} value={formatRupiah(-r.global_discount)} />}
      {r.tax_amount > 0 && <Line label={`PPN ${r.tax_rate}%`} value={formatRupiah(r.tax_amount)} />}
      {r.shipping_mode !== 'pickup' && (
        <Line label={`Ongkir${r.shipping_name ? ` ${r.shipping_name}` : ''}`} value={r.shipping_fee === 0 ? 'Gratis' : formatRupiah(r.shipping_fee)} />
      )}
      {r.cod_fee > 0 && <Line label="Biaya COD" value={formatRupiah(r.cod_fee)} />}
      <div className="mt-[0.2em] border-t-2 border-black pt-[0.3em] text-[1.25em]">
        <Line label="Total" value={formatRupiah(r.total)} strong />
      </div>
      {r.paid > 0 && <Line label={r.remaining > 0 ? 'DP / sudah dibayar' : 'Dibayar'} value={formatRupiah(r.paid)} />}
      {r.remaining > 0 && r.status !== 'cancelled' && r.status !== 'Retur' && <Line label="Sisa tagihan" value={formatRupiah(r.remaining)} strong />}
      <Line label="Metode" value={PAYMENT_LABEL[r.payment_method]} />
    </div>
  );
}

/** Rekening dan QRIS. Server sudah memutuskan mana yang boleh tampil. */
// `qr` = QR struk digital. Di kertas termal ia menumpang di kotak ini supaya pesanan kecil muat satu halaman.
export function PaymentBlock({ r, compact, qr }: { r: Pick<Receipt, 'bank' | 'qris'>; compact?: boolean; qr?: string }) {
  if (!r.bank && !r.qris) return qr ? <Qr src={qr} compact={compact} /> : null;
  return (
    <div className="mt-[0.7em] flex items-center justify-between gap-3 rounded border border-black p-[0.6em]">
      <div className="min-w-0 break-words">
        {r.bank && (
          <>
            <p>Transfer {r.bank.name}</p>
            <p className="text-[1.15em] font-bold tabular-nums">{r.bank.number}</p>
            {r.bank.holder && <p>a.n. {r.bank.holder}</p>}
          </>
        )}
        {qr && compact && <Qr src={qr} compact />}
      </div>
      {r.qris && (
        <div className="shrink-0 text-center">
          <p className="font-bold">QRIS</p>
          <img src={r.qris.image_url} crossOrigin="anonymous" alt="Kode QRIS toko" className={`mx-auto object-contain ${compact ? 'size-[26mm]' : 'size-[42mm]'}`} />
          {r.qris.name && <p className="max-w-[42mm]">{r.qris.name}</p>}
          {r.qris.nmid && !compact && <p>NMID {r.qris.nmid}</p>}
        </div>
      )}
    </div>
  );
}

export function StoreHead({ r, title, compact }: { r: Receipt; title: string; compact?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-[0.6em]">
      <div className="flex min-w-0 items-start gap-2">
        {r.store.logo_url && (
          <img src={r.store.logo_url} crossOrigin="anonymous" alt="" className={`shrink-0 object-contain ${compact ? 'size-[10mm]' : 'size-[16mm]'}`} />
        )}
        <div className="min-w-0 break-words">
          <p className="text-[1.3em] font-bold leading-tight">{r.store.name}</p>
          <p className="line-clamp-2">{r.store.address}</p>
          <p>{r.store.phone}</p>
        </div>
      </div>
      <div className="shrink-0 text-right">
        <p className="text-[1.15em] font-bold uppercase">{title}</p>
        <p className="font-semibold">{r.number}</p>
        <p>{formatDate(r.created_at)}</p>
        <p className="font-bold">{paymentState(r)}</p>
      </div>
    </div>
  );
}

function CustomerLine({ r }: { r: Receipt }) {
  const place = [r.customer.city, r.customer.province].filter(Boolean).join(', ');
  return (
    <p className="break-words py-[0.5em]">
      Untuk <strong>{r.customer.name ?? 'Pembeli umum'}</strong>
      {r.customer.phone_masked && ` · ${r.customer.phone_masked}`}
      {place && ` · ${place}`}
    </p>
  );
}

const Qr = ({ src, compact }: { src: string; compact?: boolean }) => (
  <div className="mt-[0.7em] flex items-center gap-2">
    {src && <img src={src} alt="QR struk digital" className={compact ? 'size-[17mm]' : 'size-[26mm]'} />}
    <p>Pindai untuk membuka struk digital.</p>
  </div>
);

/** PDF A4 dan invoice termal. */
export function receiptDocument(r: Receipt, title: string, qr: string, compact: boolean): DocumentParts {
  return {
    header: (
      <>
        <StoreHead r={r} title={title} compact={compact} />
        <CustomerLine r={r} />
      </>
    ),
    rows: r.items.map((i, n) => <ReceiptItem key={n} item={i} />),
    footer: (
      <>
        <ReceiptTotals r={r} />
        <PaymentBlock r={r} compact={compact} qr={compact ? qr : undefined} />
        {!compact && <Qr src={qr} />}
        {r.store.footer && <p className="mt-[0.5em] line-clamp-3 whitespace-pre-wrap text-center">{r.store.footer}</p>}
      </>
    ),
  };
}

// ---------------------------------------------------------------------------
// Packing list (termal 100x150). Tanpa harga, telepon disamarkan, catatan internal dibuang.
// ---------------------------------------------------------------------------
export interface PackOrder {
  number: string;
  created_at: string;
  name: string | null;
  phone: string | null;
  address: string;
  shipping: string;
  notes: string | null;
  items: Array<{ name: string; variant: string | null; sku: string | null; quantity: number; ordered?: number }>;
}

function PackItem({ item }: { item: PackOrder['items'][number] }) {
  return (
    <div className="flex items-start gap-2 border-b border-dashed border-neutral-400 py-[0.45em]">
      <span className="mt-[0.1em] size-[3.5mm] shrink-0 border border-black" />
      <div className="min-w-0 flex-1 break-words">
        <p className="font-semibold">
          {item.name}
          {item.variant && ` / ${item.variant}`}
        </p>
        {item.sku && <p className="text-neutral-600">{item.sku}</p>}
      </div>
      <p className="shrink-0 text-right">
        <strong className="text-[1.4em] leading-none">{item.quantity}</strong>
        {item.ordered !== undefined && item.ordered !== item.quantity && <span className="block">dari {item.ordered}</span>}
      </p>
    </div>
  );
}

// Catatan panjang dipecah jadi beberapa baris supaya bisa berpindah halaman.
const noteRows = (notes: string | null, label: string): ReactNode[] =>
  (cleanOrderNotes(notes).match(/[^\n]{1,200}(?:\s|$)|[^\n]{1,200}/g) ?? []).map((t, i) => (
    <p className="break-words pt-[0.4em]">
      {i === 0 && <strong>{label}: </strong>}
      {t.trim()}
    </p>
  ));

export function packingDocument(
  orders: PackOrder[],
  options: { storeName: string; title: string; subtitle?: string; batchNotes?: string | null },
): DocumentParts {
  const first = orders[0];
  const combined = orders.length > 1;
  const phone = first.phone ? maskPhone(normalizePhoneID(first.phone) ?? first.phone.replace(/\D/g, '')) : '';
  return {
    header: (
      <div className="border-b-2 border-black pb-[0.6em]">
        <div className="flex justify-between gap-3">
          <p className="min-w-0 break-words font-bold">{options.storeName}</p>
          <p className="shrink-0 font-bold uppercase">{options.title}</p>
        </div>
        <p className="font-semibold">
          {combined ? `${orders.length} pesanan` : `${first.number} · ${formatDate(first.created_at)}`}
          {options.subtitle && ` · ${options.subtitle}`}
        </p>
        <p className="mt-[0.4em] break-words text-[1.2em] font-bold leading-tight">{first.name ?? 'Pembeli umum'}</p>
        <p>{phone}</p>
        <p className="line-clamp-3">{first.address}</p>
        <p>{first.shipping}</p>
      </div>
    ),
    rows: orders.flatMap((o) => [
      ...(combined ? [<p className="mt-[0.4em] bg-black px-1 py-[0.2em] font-bold text-white">{`${o.number} · ${formatDate(o.created_at)}`}</p>] : []),
      ...o.items.map((i) => <PackItem item={i} />),
      ...noteRows(o.notes, 'Catatan'),
      ...noteRows(options.batchNotes ?? null, 'Catatan batch'),
    ]),
    footer: (
      <p className="flex justify-between pt-[0.6em] font-bold">
        <span>Total barang</span>
        <span>{orders.reduce((s, o) => s + o.items.reduce((t, i) => t + i.quantity, 0), 0)}</span>
      </p>
    ),
  };
}
