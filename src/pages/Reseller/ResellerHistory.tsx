import React, { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { Field } from '../../components/Field';
import { ADMIN_WA_NUMBER } from '../../components/WhatsAppChatModal';
import { fullName, shipmentState, tanggal, type ReadyReseller, type ResellerRequest } from '../../lib/reseller';
import { formatRupiah } from '../../lib/utils';
import { ResellerTransfer } from './ResellerTransfer';
import { DANGER, MUTED, PLAIN, PRIMARY, TILE, TITLE, WARN } from './ui';

export type RunRpc = (rpc: string, args: Record<string, unknown>, done: string) => Promise<boolean>;
const SHIPMENT = { dikirim: 'Dalam pengiriman', selisih: 'Selisih sedang diperiksa admin', diterima: 'Sudah diterima', 'dianggap diterima': 'Dianggap diterima' };
const DP_LABEL = { awal: 'DP awal', topup: 'Top-up', terpakai: 'Terpakai', penyesuaian: 'Penyesuaian', pengembalian: 'Pengembalian' };

export const BankAccount: React.FC<{ bank: ReadyReseller['bank'] }> = ({ bank }) => {
  const [copied, setCopied] = useState('');
  if (!bank) return <p className={MUTED}>Nomor rekening belum tersedia. Tanyakan ke admin.</p>;
  const copy = () => navigator.clipboard.writeText(bank.number).then(() => setCopied('Tersalin'), () => setCopied('Belum tersalin. Salin nomornya dengan tangan.'));
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <p className="text-sm break-words min-w-0">{bank.name} <strong className="text-base tabular-nums">{bank.number}</strong>{bank.holder && <> a.n. {bank.holder}</>}</p>
      <button type="button" onClick={copy} aria-label="Salin nomor rekening" className={PLAIN}>{copied === 'Tersalin' ? <Check className="w-4 h-4" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}Salin</button>
      <span role="status" className={MUTED}>{copied}</span>
    </div>
  );
};

const ReportForm: React.FC<{ request: ResellerRequest; busy: boolean; run: RunRpc; onClose: () => void }> = ({ request, busy, run, onClose }) => {
  const [received, setReceived] = useState(() => request.items.map((i) => String(i.quantity)));
  const [note, setNote] = useState('');
  const bad = request.items.map((i, n) => !/^\d+$/.test(received[n]) || Number(received[n]) > i.quantity);
  const short = request.items.some((i, n) => Number(received[n]) < i.quantity);
  const send = async () => {
    const items = request.items.map((i, n) => ({ id: i.id, received: Number(received[n]) }));
    if (await run('my_reseller_report', { p_id: request.id, p_items: items, p_note: note }, 'Laporan selisih terkirim')) onClose();
  };
  return (
    <div className="rounded-2xl bg-[#FBF9F6] border border-[#EAE3D8] p-3 space-y-3">
      <p className="text-sm">Isi jumlah yang <strong>datang dalam keadaan baik</strong>. Barang yang rusak tidak dihitung datang.</p>
      {request.items.map((i, n) => (
        <div key={i.id} className="space-y-1">
          <p className="text-sm font-semibold break-words">{fullName(i)} <span className="font-normal text-[#6B635A]">· dikirim {i.quantity}</span></p>
          <Field label="Datang dalam keadaan baik" aria-label={`Datang ${fullName(i)}`} type="number" inputMode="numeric" min={0} max={i.quantity} value={received[n]}
            onValue={(v) => setReceived((prev) => prev.map((x, m) => (m === n ? v : x)))} error={bad[n] ? `Isi 0 sampai ${i.quantity}` : ''} />
        </div>
      ))}
      <Field label={short ? 'Catatan (boleh kosong)' : 'Catatan (wajib bila jumlahnya lengkap)'} multiline rows={2} maxLength={500} value={note} onValue={setNote} />
      <p className={MUTED}>Kirim foto buktinya lewat <a className="font-semibold text-emerald-700 underline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(`Halo admin, ini foto selisih kiriman ${tanggal(request.shipped_at!)}.`)}`}>WhatsApp admin</a>.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-busy={busy} disabled={busy || bad.some(Boolean) || (!short && !note.trim())} onClick={send} className={PRIMARY}>Kirim laporan</button>
        <button type="button" disabled={busy} onClick={onClose} className={PLAIN}>Batal</button>
      </div>
    </div>
  );
};

interface CardProps { request: ResellerRequest; data: ReadyReseller; busy: boolean; run: RunRpc; onEdit: (request: ResellerRequest) => void }

export const RequestCard: React.FC<CardProps> = ({ request: r, data, busy, run, onEdit }) => {
  const [reporting, setReporting] = useState(false);
  const shipment = r.status === 'shipped' ? shipmentState(r) : null;
  const status = shipment ? SHIPMENT[shipment] : { submitted: 'Menunggu persetujuan admin', approved: 'Disetujui', rejected: 'Ditolak', cancelled: 'Dibatalkan', shipped: '' }[r.status];
  const receive = () => {
    if (confirm('Semua barang sudah datang, lengkap dan baik? Setelah ini selisih tidak bisa dilaporkan lagi.')) void run('my_reseller_received', { p_id: r.id }, 'Tercatat sudah diterima');
  };
  return (
    <article className={TILE} data-pengajuan={r.status}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h3 className={TITLE}>{status}</h3>
        <p className={MUTED}>{r.shipped_at ? `Dikirim ${tanggal(r.shipped_at)}` : tanggal(r.created_at)}</p>
      </div>
      <ul className="text-sm space-y-1">
        {r.items.map((i) => (
          <li key={i.id} className="flex flex-wrap justify-between gap-x-3">
            <span className="break-words min-w-0">{i.quantity} x {fullName(i)}</span>
            <span className="text-[#6B635A]">
              {i.price !== null && formatRupiah(i.price)}
              {i.received_quantity !== null && i.received_quantity < i.quantity && <strong className="text-rose-700"> · datang {i.received_quantity}</strong>}
            </span>
          </li>
        ))}
      </ul>
      {r.total !== null && <p className="text-sm font-bold">Total {formatRupiah(r.total)}{r.dp_required !== null && ` · DP 20% ${formatRupiah(r.dp_required)}`}</p>}
      {r.note && <p className={`${MUTED} break-words`}>Catatan: {r.note}</p>}
      {r.closed_reason && <p className={`${MUTED} break-words`}>Alasan: {r.closed_reason}</p>}
      {r.report_note && <p className={`${MUTED} break-words`}>Catatan selisih: {r.report_note}</p>}
      {r.status === 'submitted' && <>
        <p className={MUTED}>Total dan DP tampil setelah admin menyetujui. Selama belum disetujui, isinya masih bisa diubah.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" disabled={busy} onClick={() => onEdit(r)} className={PLAIN}>Ubah</button>
          <button type="button" disabled={busy} onClick={() => confirm('Tarik pengajuan ini?') && void run('my_reseller_request_cancel', { p_id: r.id }, 'Pengajuan ditarik')} className={DANGER}>Tarik pengajuan</button>
        </div>
      </>}
      {r.status === 'approved' && (data.dp.needed > 0 ? (
        <div className={`${WARN} space-y-2`}>
          <p>Transfer DP <strong>{formatRupiah(data.dp.needed)}</strong> supaya barang bisa dikirim, lalu tekan Saya sudah transfer.</p>
          <BankAccount bank={data.bank} />
          <ResellerTransfer data={data} saleId={null} amount={data.dp.needed} busy={busy} run={run} />
        </div>
      ) : <p className={MUTED}>DP sudah cukup. Barang sedang disiapkan admin.</p>)}
      {shipment === 'dikirim' && (reporting ? <ReportForm request={r} busy={busy} run={run} onClose={() => setReporting(false)} /> : <>
        <p className={MUTED}>Periksa barangnya paling lambat 2 x 24 jam sejak dikirim. Lewat dari itu dianggap diterima.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" aria-busy={busy} disabled={busy} onClick={receive} className={PRIMARY}>Barang diterima</button>
          <button type="button" disabled={busy} onClick={() => setReporting(true)} className={PLAIN}>Ada selisih</button>
        </div>
      </>)}
    </article>
  );
};

export const ResellerHistory: React.FC<Omit<CardProps, 'request'>> = (props) => {
  const { requests, dp_entries } = props.data;
  return (
    <div className="space-y-4">
      <h2 className={TITLE}>Pengajuan dan kiriman</h2>
      {!requests.length && <p className={MUTED}>Belum ada pengajuan.</p>}
      {requests.map((r) => <RequestCard key={r.id} {...props} request={r} />)}
      <section className={TILE} aria-label="Mutasi DP">
        <h2 className={TITLE}>Mutasi DP</h2>
        {!dp_entries.length && <p className={MUTED}>Belum ada catatan DP.</p>}
        <ul className="divide-y divide-[#EFE8DD]">
          {dp_entries.map((e) => (
            <li key={e.id} data-dp={e.kind} className="py-2 flex flex-wrap justify-between gap-x-3 text-sm">
              <span className="break-words min-w-0"><strong>{DP_LABEL[e.kind]}</strong> · {tanggal(e.paid_on)}{e.note && ` · ${e.note}`}</span>
              <strong className="tabular-nums">{e.amount > 0 && '+'}{formatRupiah(e.amount)}</strong>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
};
