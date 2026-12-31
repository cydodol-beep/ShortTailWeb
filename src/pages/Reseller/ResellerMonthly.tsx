import React, { useEffect, useState } from 'react';
import { Choice, Field } from '../../components/Field';
import { fullName, itemKey, leftProblem, lineProblem, monthlyEstimate, readDraft, soldFromLeft, tanggal, writeDraft, type MonthlyDraft, type MonthlyLine, type ReadyReseller } from '../../lib/reseller';
import { formatRupiah } from '../../lib/utils';
import { BankAccount, type RunRpc } from './ResellerHistory';
import { ResellerTransfer } from './ResellerTransfer';
import { MUTED, PLAIN, PRIMARY, TILE, TITLE, WARN } from './ui';

const MODES = [{ value: 'sisa', label: 'Sisa stok' }, { value: 'terjual', label: 'Jumlah terjual' }] as const;

interface Props { data: ReadyReseller; busy: boolean; run: RunRpc }
type Monthly = NonNullable<ReadyReseller['monthly']>;

const Amount: React.FC<{ label: string; value: number; strong?: boolean }> = ({ label, value, strong }) => (
  <div className={`flex justify-between gap-3 ${strong ? 'font-bold' : ''}`}><dt>{label}</dt><dd className="tabular-nums">{formatRupiah(value)}</dd></div>
);

const MonthlyForm: React.FC<Props & { monthly: Monthly }> = ({ data, monthly: m, busy, run }) => {
  const sent = m.report;
  const fromReport = (): MonthlyDraft => ({
    mode: 'sisa', month: m.month, note: sent?.note ?? '',
    lines: sent ? Object.fromEntries(m.stock.map((s) => {
      const l = sent.lines.find((x) => itemKey(x) === itemKey(s)) ?? { sold: 0, damaged: 0 };
      return [itemKey(s), { sold: String(l.sold || ''), damaged: String(l.damaged || ''), left: String(Math.max(s.remaining - l.sold - l.damaged, 0)) }];
    })) : {},
  });
  // Null: belum ada yang diubah, tampilkan isi terakhir dari database.
  const [draft, setDraft] = useState(() => readDraft(data.customer_id, m.month));
  useEffect(() => writeDraft(data.customer_id, draft), [data.customer_id, draft]);

  if (sent?.status === 'submitted' && !draft) {
    const names = new Map(m.stock.map((s) => [itemKey(s), fullName(s)]));
    return (
      <section className={TILE} data-laporan="submitted">
        <h2 className={TITLE}>Laporan {m.month_name}</h2>
        <p className="text-sm font-semibold">Menunggu diperiksa admin. Selama belum diperiksa, isinya masih bisa diubah.</p>
        {sent.lines.length ? (
          <ul className="text-sm space-y-1">
            {sent.lines.map((l) => <li key={itemKey(l)} className="flex flex-wrap justify-between gap-x-3"><span className="break-words min-w-0">{names.get(itemKey(l)) ?? 'Barang'}</span><span>terjual {l.sold}{l.damaged > 0 && ` · rusak/hilang ${l.damaged}`}</span></li>)}
          </ul>
        ) : <p className="text-sm">Tidak ada penjualan.</p>}
        {sent.note && <p className={`${MUTED} break-words`}>Catatan: {sent.note}</p>}
        <button type="button" disabled={busy} onClick={() => setDraft(fromReport())} className={PLAIN}>Ubah laporan</button>
      </section>
    );
  }

  const values = draft ?? fromReport();
  const line = (key: string): MonthlyLine => values.lines[key] ?? { sold: '', damaged: '' };
  const setLine = (key: string, change: Partial<MonthlyLine>) => setDraft({ ...values, lines: { ...values.lines, [key]: { ...line(key), ...change } } });
  const byLeft = values.mode === 'sisa'; // isian lama tanpa mode berarti jumlah terjual
  const lineError = byLeft ? leftProblem : lineProblem;
  const problem = m.stock.some((s) => lineError(s, values.lines[itemKey(s)]));
  // Yang dihitung dan dikirim selalu jumlah terjual, dari cara mana pun diisi.
  const counted: Record<string, MonthlyLine> = byLeft ? Object.fromEntries(m.stock.flatMap((s) => {
    const l = soldFromLeft(s, values.lines[itemKey(s)]);
    return l ? [[itemKey(s), l]] : [];
  })) : values.lines;
  const missing = byLeft ? m.stock.filter((s) => !values.lines[itemKey(s)]?.left).length : 0;
  const setMode = (mode: string) => setDraft({
    ...values, mode: mode as MonthlyDraft['mode'],
    lines: Object.fromEntries(m.stock.flatMap((s) => {
      const l = values.lines[itemKey(s)];
      if (!l || lineError(s, l)) return [];
      if (mode === 'sisa') return [[itemKey(s), l.sold || l.damaged ? { ...l, left: String(s.remaining - Number(l.sold) - Number(l.damaged)) } : { ...l, left: l.left ?? '' }]];
      return [[itemKey(s), { sold: soldFromLeft(s, l)?.sold ?? '', damaged: l.damaged }]];
    })),
  });
  const sum = monthlyEstimate(m.stock, counted, data.dp.balance);
  const send = async (empty: boolean) => {
    const lines = empty ? [] : m.stock.flatMap((s) => {
      const l = counted[itemKey(s)] ?? { sold: '', damaged: '' };
      return Number(l.sold) + Number(l.damaged) > 0 ? [{ product_id: s.product_id, variant_id: s.variant_id, sold: Number(l.sold), damaged: Number(l.damaged) }] : [];
    });
    if (!confirm(empty ? `Tidak ada satu pun barang yang terjual, rusak, atau hilang di ${m.month_name}?` : `Kirim laporan ${m.month_name}: ${sum.quantity} pcs, perkiraan transfer ${formatRupiah(sum.transfer)}?`)) return;
    if (await run('my_reseller_monthly_save', { p_month: m.month, p_lines: lines, p_note: values.note }, 'Laporan terkirim. Admin akan memeriksanya.')) setDraft(null);
  };

  return (
    <section className={TILE} data-laporan={sent?.status ?? 'baru'}>
      <h2 className={TITLE}>Laporan {m.month_name}</h2>
      {sent?.status === 'returned' && <p className={`${WARN} break-words`}><strong>Perlu diperbaiki:</strong> {sent.admin_note}</p>}
      <p className={m.late ? 'text-sm font-semibold text-rose-700' : MUTED}>{m.late ? 'Sudah lewat batas lapor' : 'Paling lambat dikirim'} {tanggal(m.due)}. {byLeft ? 'Hitung barang yang masih ada di toko, lalu isi sisanya. Yang terjual dihitung otomatis.' : 'Hitung barang di rak, lalu isi yang terjual dan yang rusak, terbuka, atau hilang.'}</p>
      {m.stock.length > 0 && <Choice label="Isi laporan dengan" value={values.mode ?? 'terjual'} options={MODES} onValue={(v) => v !== (values.mode ?? 'terjual') && setMode(v)} />}
      {!m.stock.length && <p className={MUTED}>Tidak ada barang titipan yang perlu dilaporkan untuk bulan ini.</p>}
      <ul className="divide-y divide-[#EFE8DD]">
        {m.stock.map((s) => {
          const key = itemKey(s);
          const l = line(key);
          const error = lineError(s, values.lines[key]);
          return (
            <li key={key} data-lapor={fullName(s)} className="py-3 space-y-2">
              <p className="text-sm break-words"><strong>{fullName(s)}</strong> <span className="text-[#6B635A]">· titipan {s.remaining} · {[...new Set(s.batches.map((b) => formatRupiah(b.price)))].join(' dan ')}</span></p>
              <div className="grid grid-cols-2 gap-2">
                {byLeft ? <Field label="Sisa stok" aria-label={`Sisa stok ${fullName(s)}`} type="number" inputMode="numeric" min={0} max={s.remaining} value={l.left ?? ''} onValue={(v) => setLine(key, { left: v })} error={error} />
                : <Field label="Terjual" aria-label={`Terjual ${fullName(s)}`} type="number" inputMode="numeric" min={0} max={s.remaining} value={l.sold} onValue={(v) => setLine(key, { sold: v })} error={error} />}
                <Field label="Rusak/hilang" aria-label={`Rusak, terbuka, atau hilang ${fullName(s)}`} type="number" inputMode="numeric" min={0} max={s.remaining} value={l.damaged} onValue={(v) => setLine(key, { damaged: v })} />
              </div>
              {!error && byLeft && <p className={MUTED}>{counted[key] ? <>Terjual: <strong className="text-[#262320]">{counted[key].sold}</strong></> : 'Isi 0 bila sudah habis.'}</p>}
              {!error && !byLeft && <p className={MUTED}>Harus ada di rak: <strong className="text-[#262320]">{s.remaining - Number(l.sold) - Number(l.damaged)}</strong></p>}
            </li>
          );
        })}
      </ul>
      <p className={MUTED}>Barang yang rusak, terbuka, atau hilang di toko dihitung terjual. {byLeft ? 'Cacat dari pabrik tetap dihitung sebagai sisa stok, lalu tulis di catatan.' : 'Cacat dari pabrik jangan diisi di sini, tulis di catatan.'} Yang terjual setelah laporan ini disetujui masuk laporan bulan berikutnya.</p>
      <Field label="Catatan (boleh kosong)" multiline rows={2} maxLength={500} value={values.note} onValue={(note) => setDraft({ ...values, note })} />
      {sum.quantity > 0 && !problem && (
        <dl data-perkiraan className="rounded-2xl bg-[#FBF9F6] border border-[#EAE3D8] p-3 text-sm space-y-1">
          <div className={MUTED}><dt>Perkiraan. Angka pastinya tampil setelah disetujui.</dt></div>
          <Amount label={`Omzet ${sum.quantity} pcs`} value={sum.retail} />
          <Amount label="Komisi Anda" value={sum.margin} />
          {sum.dp > 0 && <Amount label="Dipotong dari DP" value={sum.dp} />}
          <Amount label="Harus ditransfer" value={sum.transfer} strong />
        </dl>
      )}
      {missing > 0 && <p id="sisa-belum" className={MUTED}>{missing} barang belum diisi sisanya.</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-busy={busy} disabled={busy || problem || (byLeft ? missing > 0 || !m.stock.length : !sum.quantity)} aria-describedby={missing ? 'sisa-belum' : undefined} onClick={() => void send(!sum.quantity)} className={PRIMARY}>Kirim laporan</button>
        <button type="button" disabled={busy || sum.quantity > 0 || problem} onClick={() => void send(true)} className={PLAIN}>Tidak ada penjualan</button>
        {draft && <button type="button" disabled={busy} onClick={() => setDraft(null)} className={PLAIN}>{sent ? 'Batal mengubah' : 'Kosongkan'}</button>}
      </div>
    </section>
  );
};

export const ResellerMonthly: React.FC<Props> = (props) => {
  const { data, busy, run } = props;
  const m = data.monthly;
  return (
    <div className="space-y-4">
      {data.closing ? null : !m ? <p className={MUTED}>Belum ada barang titipan yang perlu dilaporkan.</p>
        : m.open ? <MonthlyForm key={m.month} {...props} monthly={m} />
        : <section className={TILE} data-laporan="tutup"><h2 className={TITLE}>Laporan {m.month_name}</h2><p className={MUTED}>Bisa diisi mulai <strong>{tanggal(m.opens_on)}</strong>, paling lambat {tanggal(m.due)}.</p></section>}

      <h2 className={TITLE}>Tagihan</h2>
      {!data.bills.length && <p className={MUTED}>Belum ada tagihan.{!data.closing && ' Tagihan tampil setelah laporan disetujui.'}</p>}
      {data.bills.map((b) => {
        const unpaid = !b.paid && !b.voided && b.transfer > 0;
        const late = unpaid && b.late;
        return (
          <article key={b.id} data-tagihan={b.receipt_number} className={TILE}>
            <div className="flex flex-wrap items-baseline justify-between gap-x-3">
              <h3 className="font-bold">{b.month_name}</h3>
              <p className={`text-sm font-semibold ${b.voided || late ? 'text-rose-700' : unpaid ? 'text-amber-800' : 'text-emerald-800'}`}>{b.voided ? 'Dibatalkan' : !unpaid ? 'Lunas' : `${late ? 'Lewat jatuh tempo' : 'Jatuh tempo'} ${tanggal(b.due)}`}</p>
            </div>
            <p className={`${MUTED} break-words`}>{b.receipt_number}{b.note && ` · ${b.note}`}</p>
            <dl className={`text-sm space-y-1 ${b.voided ? 'line-through text-[#6B635A]' : ''}`}>
              <Amount label={`Omzet ${b.qty} pcs`} value={b.retail} />
              <Amount label="Komisi Anda" value={b.profit} />
              {b.dp > 0 && <Amount label="Dipotong dari DP" value={b.dp} />}
              <Amount label="Harus ditransfer" value={b.transfer} strong />
            </dl>
            {unpaid && <><BankAccount bank={data.bank} /><ResellerTransfer data={data} saleId={b.id} amount={b.transfer} busy={busy} run={run} /></>}
          </article>
        );
      })}
      {data.zero_months.length > 0 && <p className={MUTED}>Tidak ada penjualan: {data.zero_months.join(', ')}.</p>}
    </div>
  );
};
