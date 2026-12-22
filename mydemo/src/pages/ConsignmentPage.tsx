import { useEffect, useRef, useState, type ReactNode } from 'react';
import { PaymentBlock, type DocumentParts } from '../components/documents';
import { PagedDocument, PAPER } from '../components/PagedDocument';
import { btn, ErrorLine } from '../components/ui';
import type { ConsignmentDocument, ConsignmentLink, ConsignmentReceipt } from '../lib/consignment';
import { formatDate, formatRupiah } from '../lib/format';
import { PAYMENT_LABEL } from '../lib/orders';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { BrandLoader } from '../components/BrandLoader';

// Dokumen konsinyasi publik terbatas: /?csg_receipt=<id setoran> dan /?csg_doc=<id kontrak>[&batch=][&retur=].
// Telepon dan alamat reseller hanya lengkap jika dibuka admin yang sedang login (diputuskan server).

type Party = Pick<ConsignmentReceipt, 'store' | 'reseller'>;
const cell = 'px-1 text-right tabular-nums';
const num = (n: number) => n.toLocaleString('id-ID');

function Head({ party, title, number, info }: { party: Party; title: string; number: string; info: string[] }) {
  const { store, reseller } = party;
  return (
    <>
      <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-2">
        <div className="flex min-w-0 items-start gap-2">
          {store.logo_url && <img src={store.logo_url} crossOrigin="anonymous" alt="" className="size-[16mm] shrink-0 object-contain" />}
          <div className="min-w-0 break-words">
            <p className="text-[1.3em] font-bold leading-tight">{store.name}</p>
            <p className="line-clamp-2">{store.address}</p>
            <p>{store.phone}</p>
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-[1.15em] font-bold uppercase">{title}</p>
          <p className="font-semibold">{number}</p>
          {info.map((t) => (
            <p key={t}>{t}</p>
          ))}
        </div>
      </div>
      <p className="break-words py-2">
        Reseller <strong>{reseller.name}</strong>
        {reseller.phone && ` · ${reseller.phone}`}
        <span className="block">{[reseller.address, reseller.city, reseller.province].filter(Boolean).join(', ')}</span>
      </p>
    </>
  );
}

const Row = ({ columns, cells, head }: { columns: string; cells: ReactNode[]; head?: boolean }) => (
  <div className={`grid items-start py-1 ${head ? 'border-y border-black font-bold' : 'border-b border-dashed border-neutral-300'}`} style={{ gridTemplateColumns: columns }}>
    {cells.map((c, i) => (
      <div key={i} className={i === 0 ? 'min-w-0 break-words pr-2' : cell}>
        {c}
      </div>
    ))}
  </div>
);
const Total = ({ label, value, strong }: { label: string; value: number; strong?: boolean }) => (
  <p className={`flex justify-between gap-4 ${strong ? 'border-t-2 border-black pt-1 text-[1.25em] font-bold' : ''}`}>
    <span>{label}</span>
    <span className="tabular-nums">{formatRupiah(value)}</span>
  </p>
);
const label = (i: { name: string; variant: string | null }) => i.name + (i.variant ? ` / ${i.variant}` : '');

function receiptState(r: ConsignmentReceipt): string {
  if (r.voided) return 'Dibatalkan';
  return r.remaining === 0 ? 'Lunas' : r.paid > 0 ? 'Dibayar sebagian' : 'Belum dibayar';
}

function receiptParts(r: ConsignmentReceipt): DocumentParts {
  const columns = r.stock_mode ? '3fr 0.8fr 0.8fr 0.8fr 0.9fr 1.3fr 1.5fr' : '3fr 0.9fr 1.3fr 1.3fr 1.5fr';
  return {
    header: (
      <>
        <Head party={r} title="Struk setoran konsinyasi" number={r.number} info={[formatDate(r.sale_date), `Kontrak ${r.consignment_number}`, receiptState(r)]} />
        <Row head columns={columns} cells={r.stock_mode ? ['Barang', 'Awal', 'Retur', 'Akhir', 'Terjual', 'Setor', 'Jumlah'] : ['Barang', 'Terjual', 'Eceran', 'Setor', 'Jumlah']} />
      </>
    ),
    rows: [
      ...r.items.map((i) => {
        const name = (
          <>
            {label(i)} <span className="text-neutral-600">(batch {i.batch})</span>
          </>
        );
        const tail = [formatRupiah(i.settlement_price), formatRupiah(i.line_total)];
        return <Row columns={columns} cells={r.stock_mode ? [name, num(i.opening), num(i.returned), num(i.ending), num(i.sold), ...tail] : [name, num(i.sold), formatRupiah(i.regular_price), ...tail]} />;
      }),
      ...(r.commissions.length > 0 ? [<p className="pt-3 font-bold">Komisi khusus reseller</p>] : []),
      ...r.commissions.map((c) => (
        <Row
          columns="4fr 1fr 1.6fr 1.5fr"
          cells={[`${c.source}: ${label(c)}`, `${num(c.quantity)} pcs`, c.type === 'percent' ? `${c.rate}% dari eceran` : `${formatRupiah(c.rate)} per pcs`, formatRupiah(-c.amount)]}
        />
      )),
    ],
    footer: (
      <>
        <div className="ml-auto mt-3 flex w-[95mm] flex-col gap-1">
          <Total label="Nilai eceran" value={r.retail} />
          <Total label="Keuntungan reseller" value={-r.profit} />
          {r.commission > 0 && <Total label="Komisi khusus" value={-r.commission} />}
          <Total label="Total setoran ke toko" value={r.total} strong />
          <Total label={`Dibayar${r.paid > 0 ? ` (${PAYMENT_LABEL[r.payment_method]})` : ''}`} value={r.paid} />
          {r.remaining > 0 && !r.voided && <Total label="Sisa tagihan" value={r.remaining} />}
        </div>
        <PaymentBlock r={r} />
      </>
    ),
  };
}

function Signatures({ store, reseller }: { store: string; reseller: string }) {
  return (
    <div className="mt-6 grid grid-cols-2 gap-8 text-center">
      {[
        ['Pihak toko', store],
        ['Reseller', reseller],
      ].map(([role, name]) => (
        <div key={role}>
          <p>{role}</p>
          <p className="mt-[18mm] break-words border-t border-black pt-1">{name}</p>
        </div>
      ))}
    </div>
  );
}

const TERMS = [
  'Barang tetap milik toko sampai terjual dan setorannya dibayar.',
  'Reseller menyetor harga setor pada tabel untuk setiap barang yang terjual, dikurangi komisi khusus jika ada.',
  'Barang yang belum terjual dikembalikan, atau diperpanjang atas persetujuan toko, paling lambat pada tanggal jatuh tempo tiap batch.',
  'Jumlah terjual dapat dihitung dari stok awal dikurangi retur dan stok akhir. Barang yang tidak ada saat penghitungan dihitung sebagai terjual.',
];

function documentParts(d: ConsignmentDocument, single: boolean): DocumentParts {
  const sign = <Signatures store={d.store.name} reseller={d.reseller.name} />;
  if (d.return) {
    const r = d.return;
    const columns = '4fr 1.5fr 1fr 1fr';
    return {
      header: (
        <>
          <Head party={d} title="Berita acara retur" number={r.number} info={[formatDate(r.date), `Kontrak ${d.number}`, ...(r.voided ? ['Dibatalkan'] : [])]} />
          <Row head columns={columns} cells={['Barang', 'SKU', 'Batch', 'Jumlah']} />
        </>
      ),
      rows: r.items.map((i) => <Row columns={columns} cells={[label(i), i.sku ?? '–', i.batch, num(i.quantity)]} />),
      footer: (
        <>
          <p className="flex justify-between py-2 font-bold">
            <span>Total barang diretur</span>
            <span>{num(r.items.reduce((s, i) => s + i.quantity, 0))}</span>
          </p>
          <p>Kondisi: {r.restocked ? 'layak jual, kembali ke stok toko' : 'tidak kembali ke stok jual'}</p>
          {r.reason && <p className="break-words">Alasan: {r.reason}</p>}
          {sign}
        </>
      ),
    };
  }
  const batches = d.batches ?? [];
  const columns = '3.4fr 0.8fr 1.3fr 0.9fr 1.3fr 1.5fr';
  return {
    header: (
      <>
        <Head
          party={d}
          title={single ? 'Surat jalan konsinyasi' : 'Perjanjian konsinyasi'}
          number={single ? batches[0].code : d.number}
          info={single ? [`Dititip ${formatDate(batches[0].date)}`, `Jatuh tempo ${formatDate(batches[0].due_date)}`] : [formatDate(d.consigned_date), `Berlaku sampai ${formatDate(d.due_date)}`]}
        />
        <Row head columns={columns} cells={['Barang', 'Jumlah', 'Eceran', 'Diskon', 'Setor', 'Total setor']} />
      </>
    ),
    rows: batches.flatMap((b) => [
      ...(single
        ? []
        : [
            <p className="mt-2 bg-neutral-200 px-1 py-1 font-bold">
              Batch {b.number} · {b.code} · dititip {formatDate(b.date)} · jatuh tempo {formatDate(b.due_date)}
            </p>,
          ]),
      ...b.items.map((i) => (
        <Row
          columns={columns}
          cells={[
            <>
              {label(i)}
              {i.sku && <span className="text-neutral-600"> · {i.sku}</span>}
            </>,
            num(i.quantity),
            formatRupiah(i.regular_price),
            `${i.discount}%`,
            formatRupiah(i.settlement_price),
            formatRupiah(i.settlement_price * i.quantity),
          ]}
        />
      )),
    ]),
    footer: (
      <>
        <div className="ml-auto mt-3 flex w-[95mm] flex-col gap-1">
          <p className="flex justify-between">
            <span>Total barang</span>
            <span>{num(batches.reduce((s, b) => s + b.quantity, 0))} pcs</span>
          </p>
          <Total label="Nilai eceran" value={batches.reduce((s, b) => s + b.retail, 0)} />
          <Total label="Nilai setor jika semua terjual" value={batches.reduce((s, b) => s + b.net, 0)} strong />
        </div>
        {!single && (
          <div className="mt-4">
            <p className="font-bold">Ketentuan</p>
            <ol className="list-decimal pl-5">
              {TERMS.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ol>
          </div>
        )}
        {sign}
      </>
    ),
  };
}

export default function ConsignmentPage({ link }: { link: ConsignmentLink }) {
  const [data, setData] = useState<{ receipt?: ConsignmentReceipt; document?: ConsignmentDocument } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [fit, setFit] = useState(false);
  const [pages, setPages] = useState(1);
  const container = useRef<HTMLDivElement>(null);
  const batch = link.kind === 'document' ? link.batch : null;
  const retur = link.kind === 'document' ? link.retur : null;

  useEffect(() => {
    let active = true;
    const ids = [link.id, batch, retur].filter((x) => x !== null);
    if (!supabase || ids.some((x) => !/^[0-9a-f-]{36}$/i.test(x))) {
      setError('Dokumen tidak ditemukan. Minta tautan baru ke toko.');
      return;
    }
    const call =
      link.kind === 'receipt'
        ? supabase.rpc('public_consignment_receipt', { p_sale_id: link.id })
        : supabase.rpc('public_consignment_document', { p_consignment_id: link.id, p_batch_id: batch, p_return_id: retur });
    void call.then(({ data: result, error: e }) => {
      if (!active) return;
      if (e) setError('Dokumen gagal dimuat. Periksa koneksi, lalu muat ulang halaman.');
      else if (!result) setError('Dokumen tidak ditemukan. Minta tautan baru ke toko.');
      else setData(link.kind === 'receipt' ? { receipt: result as ConsignmentReceipt } : { document: result as ConsignmentDocument });
    });
    return () => {
      active = false;
    };
  }, [link.kind, link.id, batch, retur]);

  const r = data?.receipt;
  const d = data?.document;
  const title = r ? `Setoran ${r.number}` : d ? (d.return ? `Retur ${d.return.number}` : batch ? `Surat jalan ${d.batches![0].code}` : `Perjanjian ${d.number}`) : 'Dokumen konsinyasi';
  const parts = r ? receiptParts(r) : d ? documentParts(d, batch !== null) : null;

  async function onDownload() {
    setBusy(true);
    setError(null);
    try {
      await (await import('../lib/exportDocument')).downloadPdf(container.current!, title.replace(' ', '-'), PAPER.a4);
    } catch {
      setError('PDF gagal dibuat. Coba tombol Cetak, lalu pilih Simpan sebagai PDF.');
    }
    setBusy(false);
  }
  async function onCopy() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      setError(`Tautan tidak bisa disalin otomatis. Salin manual: ${window.location.href}`);
    }
  }

  return (
    <main className="min-h-dvh bg-sketch-paper px-3 py-4 text-ink print:min-h-0 print:bg-white print:p-0">
      <Seo title={title} description="Dokumen konsinyasi." path="/" noindex />
      <div className="no-print mx-auto mb-4 flex max-w-[210mm] flex-col gap-3">
        <h1 className="font-display text-xl font-semibold">{title}</h1>
        {r && (
          <p>
            {receiptState(r)}. Total setoran <strong>{formatRupiah(r.total)}</strong>
            {r.remaining > 0 && !r.voided && (
              <>
                , sisa <strong>{formatRupiah(r.remaining)}</strong>
              </>
            )}
            .
          </p>
        )}
        <ErrorLine message={error} />
        {!parts && !error && <BrandLoader label="Memuat dokumen…" />}
        {parts && (
          <>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={() => window.print()} className={`${btn} bg-mint`}>
                Cetak A4
              </button>
              <button type="button" disabled={busy} onClick={() => void onDownload()} className={`${btn} bg-comic-yellow`}>
                {busy ? 'Membuat PDF…' : 'Unduh PDF'}
              </button>
              <button type="button" onClick={() => void onCopy()} className={`${btn} bg-white`}>
                {copied ? 'Tersalin' : 'Salin tautan'}
              </button>
              <a href={`https://wa.me/?text=${encodeURIComponent(`${title}:\n${window.location.href}`)}`} target="_blank" rel="noreferrer" className={`${btn} bg-white`}>
                Bagikan WhatsApp
              </a>
            </div>
            {(pages === 2 || fit) && (
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={fit} onChange={(e) => setFit(e.target.checked)} />
                Kecilkan supaya muat satu halaman
              </label>
            )}
          </>
        )}
      </div>
      {parts && (
        <div ref={container} className="mx-auto max-w-[210mm] text-[11px] text-black print:max-w-none">
          <PagedDocument paper="a4" {...parts} fit={fit} onPages={setPages} />
        </div>
      )}
    </main>
  );
}
