import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Product } from '../../types';
import { agreementNotice, loadMyAgreement, type MyAgreement } from '../../lib/agreement';
import { customerAuth } from '../../lib/customerAuth';
import { closingNotice, consignable, fullName, readCart, resellerError, shipmentState, tanggal, writeCart, type ReadyReseller, type ResellerLine, type ResellerRequest } from '../../lib/reseller';
import { formatRupiah } from '../../lib/utils';
import { ResellerAgreement } from './ResellerAgreement';
import { BankAccount, RequestCard, ResellerHistory, type RunRpc } from './ResellerHistory';
import { ResellerMonthly } from './ResellerMonthly';
import { ResellerCart, ResellerShop } from './ResellerShop';
import { ResellerTransfer } from './ResellerTransfer';
import { MUTED, PLAIN, TILE, TITLE, WARN } from './ui';

const TABS = ['Beranda', 'Pilih barang', 'Keranjang', 'Laporan', 'Riwayat', 'Perjanjian'] as const;

interface ResellerPageProps {
  data: ReadyReseller;
  /** Kosong selama katalog dimuat. */
  products: Product[];
  storeLogo: string | null;
  onReload: () => Promise<void>;
  onReloadProducts: () => void;
  onLeave: () => void;
  onSignOut: () => void;
}

/** Pasang dengan key={data.customer_id}, supaya isi layar tidak terbawa ke akun lain. */
export const ResellerPage: React.FC<ResellerPageProps> = ({ data, products, storeLogo, onReload, onReloadProducts, onLeave, onSignOut }) => {
  const [tab, setTab] = useState<(typeof TABS)[number]>('Beranda');
  const [cart, setCart] = useState<ResellerLine[]>(() => readCart(data.customer_id));
  const [cartNote, setCartNote] = useState('');
  // Mengubah pengajuan memakai salinan sendiri; keranjang yang sedang disusun tidak tersentuh.
  const [edit, setEdit] = useState<{ id: string; lines: ResellerLine[]; note: string } | null>(null);
  const [message, setMessage] = useState<{ text: string; bad: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);
  const catalog = useMemo(() => consignable(products, data.excluded), [products, data.excluded]);

  const [agreement, setAgreement] = useState<MyAgreement | null>(null);
  const [agreementState, setAgreementState] = useState<'loading' | 'ready' | 'failed'>('loading');
  const loadAgreement = useCallback(() => loadMyAgreement().then((a) => { setAgreement(a); setAgreementState('ready'); }, () => setAgreementState('failed')), []);
  useEffect(() => { void loadAgreement(); }, [loadAgreement]);

  useEffect(() => writeCart(data.customer_id, cart), [data.customer_id, cart]);
  useEffect(() => {
    const onVisible = () => { if (document.visibilityState === 'visible') { void onReload(); void loadAgreement(); } };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [onReload, loadAgreement]);
  useEffect(() => {
    if (!message || message.bad) return;
    const timer = window.setTimeout(() => setMessage(null), 5000);
    return () => window.clearTimeout(timer);
  }, [message]);

  const run: RunRpc = async (rpc, args, done) => {
    if (running.current) return false;
    running.current = true;
    setBusy(true);
    setMessage(null);
    const { error } = await customerAuth.rpc(rpc, args);
    if (!error) setMessage({ text: done, bad: false });
    else setMessage({ text: resellerError(error), bad: true });
    window.scrollTo({ top: 0 }); // pesannya di atas halaman
    await Promise.all([onReload(), loadAgreement()]);
    running.current = false;
    setBusy(false);
    return !error;
  };

  const open = (next: (typeof TABS)[number]) => { setTab(next); window.scrollTo({ top: 0 }); };
  const active = edit ?? { id: null, lines: cart, note: cartNote };
  const setLines = (lines: ResellerLine[]) => (edit ? setEdit({ ...edit, lines }) : setCart(lines));
  const openRequest = data.requests.find((r) => r.status === 'submitted' || r.status === 'approved');
  const send = async () => {
    const items = active.lines.map(({ product_id, variant_id, quantity }) => ({ product_id, variant_id, quantity }));
    if (await run('my_reseller_request_save', { p_items: items, p_note: active.note, p_id: active.id }, active.id ? 'Perubahan tersimpan' : 'Pengajuan terkirim. Admin akan memeriksanya.')) {
      if (edit) setEdit(null);
      else { setCart([]); setCartNote(''); }
      open('Riwayat');
    } else onReloadProducts(); // barang atau harganya mungkin baru saja berubah
  };
  const startEdit = (r: ResellerRequest) => {
    setEdit({ id: r.id, note: r.note ?? '', lines: r.items.map((i) => ({ product_id: i.product_id, variant_id: i.variant_id, quantity: i.quantity, name: fullName(i) })) });
    open('Keranjang');
  };

  const closed = !!data.closing;
  const tabs = closed ? TABS.filter((t) => t !== 'Pilih barang' && t !== 'Keranjang') : TABS;
  const shown = tabs.includes(tab) ? tab : 'Beranda'; // tabnya bisa hilang selagi terbuka
  const cardProps = { data, busy, run, onEdit: startEdit };
  const current = data.requests.filter((r) => ['submitted', 'approved'].includes(r.status) || (r.status === 'shipped' && ['dikirim', 'selisih'].includes(shipmentState(r))));
  const remaining = data.stock.reduce((sum, s) => sum + s.remaining, 0);
  const notice = closed ? null : agreementNotice(agreement);
  const month = data.monthly;
  const reportNotice = !month?.remind || month.report?.status === 'submitted' ? '' : month.report ? `Laporan ${month.month_name} perlu diperbaiki.`
    : month.open ? `Laporan ${month.month_name} ${month.late ? 'sudah lewat batas' : 'sudah bisa diisi, paling lambat'} ${tanggal(month.due)}.` : `Laporan ${month.month_name} bisa diisi mulai ${tanggal(month.opens_on)}.`;
  const unpaid = data.bills.filter((b) => !b.paid && !b.voided && b.transfer > 0);
  const value = data.stock.reduce((sum, s) => sum + s.remaining * s.price, 0);

  return (
    <div className="min-h-screen bg-[#FBF9F6] text-[#262320] font-sans selection:bg-emerald-100">
      <header className="print:hidden sticky top-0 z-30 border-b border-[#EAE3D8] bg-[#FBF9F6]">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-3 gap-y-2">
          {storeLogo && <img src={storeLogo} alt="" className="w-10 h-10 rounded-xl object-contain" />}
          <div className="min-w-0 flex-1 basis-20">
            <h1 className="font-editorial text-xl font-semibold leading-tight break-words">{agreement?.store.name ?? data.name}</h1>
            <p className="text-xs text-[#6B635A]">Halaman Reseller</p>
          </div>
          <button type="button" onClick={onLeave} className={`${PLAIN} max-sm:px-2.5 max-sm:text-[13px]`}>Belanja pribadi</button>
          <button type="button" onClick={onSignOut} className={`${PLAIN} max-sm:px-2.5 max-sm:text-[13px]`}>Keluar</button>
        </div>
        <div role="tablist" aria-label="Halaman reseller" className={`max-w-5xl mx-auto px-2 sm:px-6 grid ${closed ? 'grid-cols-4' : 'grid-cols-3 sm:grid-cols-6'}`}>
          {tabs.map((label) => (
            <button key={label} type="button" role="tab" aria-selected={shown === label} onClick={() => open(label)}
              className={`min-h-11 px-0.5 text-xs leading-tight sm:text-sm border-b-2 cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-emerald-600 ${shown === label ? 'border-emerald-700 font-bold text-emerald-800' : 'border-transparent font-medium text-[#5C554D]'}`}>
              {label}{label === 'Keranjang' && active.lines.length > 0 && ` (${active.lines.length})`}
            </button>
          ))}
        </div>
      </header>

      <main className="max-w-5xl mx-auto px-4 sm:px-6 py-5 space-y-4">
        {data.closing && <p data-berakhir className={`${WARN} print:hidden font-semibold`}>{closingNotice(data.closing)}</p>}
        {notice && (
          <div data-ajakan className={`${WARN} print:hidden flex flex-wrap items-center justify-between gap-2`}>
            <p className="break-words min-w-0 font-semibold">{notice}</p>
            {shown !== 'Perjanjian' && <button type="button" onClick={() => open('Perjanjian')} className={PLAIN}>{agreement?.status === 'signed' ? 'Lihat perjanjian' : agreement?.ready ? 'Baca dan tanda tangani' : 'Isi data toko'}</button>}
          </div>
        )}
        <p role={message?.bad ? 'alert' : 'status'} className={!message ? 'sr-only' : message.bad ? 'print:hidden rounded-xl bg-rose-50 border border-rose-200 px-3 py-2 text-sm font-semibold text-rose-800' : 'print:hidden rounded-xl bg-emerald-50 border border-emerald-200 px-3 py-2 text-sm font-semibold text-emerald-900'}>{message?.text}</p>

        {shown === 'Beranda' && <>
          <div className="grid grid-cols-2 gap-3">
            <section className={TILE}>
              <h2 className={MUTED}>Saldo DP</h2>
              <p className="text-lg sm:text-2xl font-bold tabular-nums">{formatRupiah(data.dp.balance)}</p>
            </section>
            <section className={TILE}>
              <h2 className={MUTED}>Stok titipan</h2>
              <p className="text-lg sm:text-2xl font-bold tabular-nums">{formatRupiah(value)}</p>
              <p className={MUTED}>{remaining} pcs</p>
            </section>
          </div>
          {data.held && !closed && <p data-tertahan className={WARN}><strong>Kiriman berikutnya tertahan.</strong> {data.held}</p>}
          {reportNotice && (
            <div data-ingat-laporan className={`${WARN} flex flex-wrap items-center justify-between gap-2`}>
              <p className="min-w-0 font-semibold">{reportNotice}</p>
              {month?.open && <button type="button" onClick={() => open('Laporan')} className={PLAIN}>Isi laporan</button>}
            </div>
          )}
          {unpaid.length > 0 && (
            <div data-belum-lunas className={`${WARN} flex flex-wrap items-center justify-between gap-2`}>
              <p className="min-w-0">{unpaid.length === 1 ? `Tagihan ${unpaid[0].month_name}` : `${unpaid.length} tagihan belum lunas`}: <strong>{formatRupiah(unpaid.reduce((sum, b) => sum + b.transfer, 0))}</strong>, jatuh tempo {tanggal(unpaid.map((b) => b.due).sort()[0])}</p>
              <button type="button" onClick={() => open('Laporan')} className={PLAIN}>Lihat tagihan</button>
            </div>
          )}
          {data.dp.needed > 0 && !openRequest && !closed && (
            <div className={`${WARN} space-y-2`}>
              <p>Saldo DP perlu ditambah <strong>{formatRupiah(data.dp.needed)}</strong> sebelum kiriman berikutnya.</p>
              <ResellerTransfer data={data} saleId={null} amount={data.dp.needed} busy={busy} run={run} />
            </div>
          )}
          {data.prices.length > 0 && !closed && (
            <section className={TILE} aria-label="Harga baru">
              <h2 className={TITLE}>Harga baru</h2>
              <ul className="text-sm space-y-1">{data.prices.map((p, n) => <li key={n} className="break-words">{fullName(p)}: <strong>{formatRupiah(p.new_price)}</strong> mulai {tanggal(p.effective_from)}</li>)}</ul>
            </section>
          )}
          {current.map((r) => <RequestCard key={r.id} {...cardProps} request={r} />)}
          {!data.requests.length && !closed && (
            <section className={TILE}>
              <h2 className={TITLE}>Mulai titipan pertama</h2>
              <p className={MUTED}>Pilih barang senilai minimal {formatRupiah(5_000_000)}, atau mulai dari paket starter lalu ubah jumlahnya.</p>
              <button type="button" onClick={() => open('Pilih barang')} className={PLAIN}>Pilih barang</button>
            </section>
          )}
          <section className={TILE} aria-label="Stok titipan per barang">
            <h2 className={TITLE}>Barang titipan</h2>
            {!data.stock.length && <p className={MUTED}>Belum ada barang titipan.</p>}
            <ul className="divide-y divide-[#EFE8DD]">
              {data.stock.map((s, n) => (
                <li key={n} data-titipan={fullName(s)} className="py-2 flex flex-wrap justify-between gap-x-3 text-sm">
                  <span className="break-words min-w-0"><strong>{fullName(s)}</strong> <span className="text-[#6B635A]">{s.batch_code} · {formatRupiah(s.price)}</span></span>
                  <span>diterima {s.received} · terjual {s.sold} · <strong>sisa {s.remaining}</strong></span>
                </li>
              ))}
            </ul>
          </section>
          <section className={TILE} aria-label="Rekening ShortTail">
            <h2 className={TITLE}>Rekening ShortTail</h2>
            <BankAccount bank={data.bank} />
          </section>
        </>}
        {shown === 'Pilih barang' && <ResellerShop data={data} catalog={catalog} lines={active.lines} onChange={setLines} onOpenCart={() => open('Keranjang')} />}
        {shown === 'Keranjang' && (
          <ResellerCart data={data} catalog={catalog} lines={active.lines} onChange={setLines} note={active.note} onNote={(note) => (edit ? setEdit({ ...edit, note }) : setCartNote(note))}
            editing={!!edit} blocked={!edit && !!openRequest} busy={busy} onSend={send} onCancelEdit={() => setEdit(null)} onOpenShop={() => open('Pilih barang')} />
        )}
        {shown === 'Laporan' && <ResellerMonthly data={data} busy={busy} run={run} />}
        {shown === 'Riwayat' && <ResellerHistory {...cardProps} />}
        {shown === 'Perjanjian' && (agreement ? <ResellerAgreement agreement={agreement} logo={storeLogo} busy={busy} run={run} />
          : agreementState === 'loading' ? <p className={MUTED}>Memuat perjanjian…</p>
          : agreementState === 'ready' ? <p className={MUTED}>Perjanjian belum tersedia. Hubungi admin.</p> : (
            <div className="space-y-2">
              <p role="alert" className={MUTED}>Perjanjian belum bisa dimuat. Periksa koneksi internet.</p>
              <button type="button" onClick={() => void loadAgreement()} className={PLAIN}>Coba lagi</button>
            </div>
          ))}
      </main>
    </div>
  );
};
