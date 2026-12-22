import { useEffect, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { PagedDocument, PAPER } from '../components/PagedDocument';
import { PaymentBlock, receiptDocument, ReceiptItem, ReceiptTotals, StoreHead } from '../components/documents';
import { btn, btnPrimary, ErrorLine } from '../components/ui';
import { fetchReceipt, receiptUrl, whatsappUrl, type Receipt } from '../lib/receipt';
import { Seo } from '../seo/Seo';
import { BrandLoader, Spinner } from '../components/BrandLoader';

// Struk digital publik (/?receipt=<id>). Tanpa login dan tanpa navigasi toko atau admin.
// Datanya hanya yang dikeluarkan RPC public_receipt.
export default function ReceiptPage({ orderId }: { orderId: string }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [state, setState] = useState<'loading' | 'missing' | 'ready'>('loading');
  const [qr, setQr] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fit, setFit] = useState(false);
  const [pages, setPages] = useState(1);
  const card = useRef<HTMLDivElement>(null);
  const a4 = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let active = true;
    setState('loading');
    setError(null);
    fetchReceipt(orderId)
      .then((r) => {
        if (!active) return;
        setReceipt(r);
        setState(r ? 'ready' : 'missing');
      })
      .catch(() => {
        if (!active) return;
        setError('Struk gagal dimuat. Periksa koneksi, lalu muat ulang halaman.');
        setState('missing');
      });
    void QRCode.toDataURL(receiptUrl(orderId), { margin: 1, width: 400 }).then((url) => active && setQr(url));
    return () => {
      active = false;
    };
  }, [orderId]);

  const seo = <Seo title={receipt ? `Struk ${receipt.number}` : 'Struk digital'} description="Struk digital pesanan." path="/" noindex />;
  if (state !== 'ready' || !receipt) {
    return (
      <main className="flex min-h-dvh items-center justify-center aurora p-4 text-ink">
        {seo}
        {state === 'loading' ? (
          <BrandLoader label="Memuat struk…" />
        ) : error ? (
          <ErrorLine message={error} />
        ) : (
          <p>Struk tidak ditemukan. Minta tautan baru ke toko.</p>
        )}
      </main>
    );
  }

  const filename = `Struk-${receipt.number}`;
  async function run(job: (m: typeof import('../lib/exportDocument')) => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await job(await import('../lib/exportDocument'));
    } catch {
      setError('File gagal dibuat. Coba tombol Cetak, lalu pilih Simpan sebagai PDF.');
    }
    setBusy(false);
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(receiptUrl(orderId));
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(`Tautan tidak bisa disalin otomatis. Salin manual: ${receiptUrl(orderId)}`);
    }
  }

  const place = [receipt.customer.city, receipt.customer.province].filter(Boolean).join(', ');
  return (
    <main className="min-h-dvh aurora px-3 py-4 text-ink print:min-h-0 print:bg-white print:p-0">
      {seo}
      <div className="no-print mx-auto flex max-w-md flex-col gap-4">
        <h1 className="sr-only">Struk {receipt.number}</h1>
        <div ref={card} className="border-2 border-ink bg-white p-4 text-sm text-black">
          <div className="text-xs">
            <StoreHead r={receipt} title="Struk" compact />
          </div>
          <p className="break-words py-2">
            Untuk <strong>{receipt.customer.name ?? 'Pembeli umum'}</strong>
            {receipt.customer.phone_masked && <span className="block">{receipt.customer.phone_masked}</span>}
            {place && <span className="block">{place}</span>}
          </p>
          {receipt.items.map((i, n) => (
            <ReceiptItem key={n} item={i} />
          ))}
          <ReceiptTotals r={receipt} />
          <PaymentBlock r={receipt} />
          {qr && <img src={qr} alt="QR struk digital" className="mx-auto mt-4 size-28" />}
          {receipt.store.footer && <p className="mt-3 whitespace-pre-wrap text-center">{receipt.store.footer}</p>}
        </div>

        <ErrorLine message={error} />
        <div className="grid grid-cols-2 gap-2">
          <button type="button" onClick={() => void copy()} className={`${btn}`}>
            {copied ? 'Tersalin' : 'Salin tautan'}
          </button>
          <a href={whatsappUrl(orderId, receipt.number)} target="_blank" rel="noreferrer" className={`${btnPrimary}`}>
            Bagikan WhatsApp
          </a>
          <button type="button" disabled={busy} onClick={() => void run((m) => m.downloadImage(card.current!, filename, 'png'))} className={`${btn}`}>
            Simpan PNG
          </button>
          <button type="button" disabled={busy} onClick={() => void run((m) => m.downloadImage(card.current!, filename, 'jpeg'))} className={`${btn}`}>
            Simpan JPEG
          </button>
          <button type="button" disabled={busy} onClick={() => void run((m) => m.downloadPdf(a4.current!, filename, PAPER.a4))} className={`${btnPrimary}`}>
            {busy && <Spinner />}
            {busy ? 'Membuat file…' : 'Unduh PDF A4'}
          </button>
          <button type="button" onClick={() => window.print()} className={`${btn}`}>
            Cetak A4
          </button>
        </div>
        {/* Lebih dari dua halaman tidak ditawarkan: hurufnya jadi terlalu kecil untuk dibaca. */}
        {(pages === 2 || fit) && (
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} />
            Kecilkan PDF supaya muat satu halaman
          </label>
        )}
      </div>
      <div ref={a4} className="doc-offscreen text-[11px]" aria-hidden>
        <PagedDocument paper="a4" {...receiptDocument(receipt, 'Struk', qr, false)} perPage={receipt.store.items_per_page} fit={fit} onPages={setPages} />
      </div>
    </main>
  );
}
