import React, { useState } from 'react';
import { Field } from '../../components/Field';
import { ADMIN_WA_NUMBER } from '../../components/WhatsAppChatModal';
import { tanggal, todayJakarta, type ReadyReseller } from '../../lib/reseller';
import { formatRupiah } from '../../lib/utils';
import type { RunRpc } from './ResellerHistory';
import { MUTED, PLAIN, PRIMARY } from './ui';

interface TransferProps {
  data: ReadyReseller;
  /** Null berarti DP. */
  saleId: string | null;
  amount: number;
  busy: boolean;
  run: RunRpc;
}

/** Kabar "Saya sudah transfer" untuk satu tagihan atau untuk DP, beserta jawaban admin. */
export const ResellerTransfer: React.FC<TransferProps> = ({ data, saleId, amount, busy, run }) => {
  // ID dibuat saat formulir dibuka, supaya percobaan ulang setelah jaringan putus tidak tercatat dua kali.
  const [form, setForm] = useState<{ id: string; paidOn: string; amount: string } | null>(null);
  const last = data.transfers.find((t) => t.sale_id === saleId);

  if (last?.status === 'open') {
    const text = `Halo admin, ini bukti transfer ${formatRupiah(last.amount)} tanggal ${tanggal(last.paid_on)} dari ${data.name}.`;
    return (
      <p data-transfer="open" className="text-sm">
        Transfer {formatRupiah(last.amount)} tanggal {tanggal(last.paid_on)} sedang diperiksa admin. Kirim buktinya lewat{' '}
        <a className="inline-block py-2 font-semibold text-emerald-700 underline" target="_blank" rel="noopener noreferrer" href={`https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent(text)}`}>WhatsApp admin</a>.
      </p>
    );
  }
  const badAmount = !form || !/^[1-9]\d{0,9}$/.test(form.amount);
  const send = async () => {
    if (form && await run('my_reseller_transfer', { p_id: form.id, p_sale: saleId, p_amount: Number(form.amount), p_paid_on: form.paidOn }, 'Kabar transfer terkirim. Admin akan memeriksanya.')) setForm(null);
  };
  return (
    <div className="space-y-2">
      {last?.status === 'rejected' && <p data-transfer="rejected" className="text-sm font-semibold text-rose-700 break-words">Transfer {tanggal(last.paid_on)} belum masuk: {last.admin_note}</p>}
      {!form ? <button type="button" disabled={busy} onClick={() => setForm({ id: crypto.randomUUID(), paidOn: todayJakarta(), amount: String(amount) })} className={PRIMARY}>Saya sudah transfer</button> : (
        <div className="rounded-2xl bg-[#FBF9F6] border border-[#EAE3D8] p-3 space-y-3 text-[#262320]">
          {saleId ? <p className="text-sm">Jumlah transfer <strong>{formatRupiah(amount)}</strong></p>
            : <Field label="Jumlah transfer (Rp)" inputMode="numeric" value={form.amount} onValue={(v) => setForm({ ...form, amount: v })} error={badAmount ? 'Isi jumlahnya dengan angka saja' : ''} />}
          <Field label="Tanggal transfer" type="date" max={todayJakarta()} value={form.paidOn} onValue={(v) => setForm({ ...form, paidOn: v })} error={form.paidOn ? '' : 'Isi tanggalnya'} />
          <p className={MUTED}>Setelah terkirim, kirim foto buktinya lewat WhatsApp.</p>
          <div className="flex flex-wrap gap-2">
            <button type="button" aria-busy={busy} disabled={busy || badAmount || !form.paidOn} onClick={send} className={PRIMARY}>Kirim kabar</button>
            <button type="button" disabled={busy} onClick={() => setForm(null)} className={PLAIN}>Batal</button>
          </div>
        </div>
      )}
    </div>
  );
};
