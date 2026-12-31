import React, { useMemo, useState } from 'react';
import { Minus, Package, Plus, Search, Trash2 } from 'lucide-react';
import { Field } from '../../components/Field';
import { cartSummary, itemKey, validQuantity, type ReadyReseller, type ResellerItem, type ResellerLine } from '../../lib/reseller';
import { formatRupiah } from '../../lib/utils';
import { DANGER, MUTED, PLAIN, PRIMARY, TILE, TITLE, WARN } from './ui';

type SetLines = (lines: ResellerLine[]) => void;
const withQuantity = (lines: ResellerLine[], item: Omit<ResellerLine, 'quantity'>, quantity: number): ResellerLine[] =>
  lines.some((l) => itemKey(l) === itemKey(item))
    ? lines.map((l) => (itemKey(l) === itemKey(item) ? { ...l, quantity } : l))
    : [...lines, { product_id: item.product_id, variant_id: item.variant_id, name: item.name, quantity }];
const without = (lines: ResellerLine[], item: { product_id: string; variant_id: string | null }) => lines.filter((l) => itemKey(l) !== itemKey(item));

const Quantity: React.FC<{ line: ResellerLine; lines: ResellerLine[]; onChange: SetLines }> = ({ line, lines, onChange }) => {
  const set = (n: number) => onChange(withQuantity(lines, line, n));
  const step = 'w-11 h-11 shrink-0 inline-flex items-center justify-center text-emerald-800 hover:bg-emerald-50 cursor-pointer focus-visible:outline-2 focus-visible:outline-emerald-600';
  return (
    <div className={`inline-flex items-center rounded-xl border bg-white overflow-hidden ${validQuantity(line.quantity) ? 'border-[#E5DDD2]' : 'border-rose-600'}`}>
      <button type="button" aria-label={`Kurangi ${line.name}`} className={step} onClick={() => (line.quantity > 1 ? set(line.quantity - 1) : onChange(without(lines, line)))}><Minus className="w-4 h-4" /></button>
      <input
        type="number" inputMode="numeric" min={1} max={9999} aria-label={`Jumlah ${line.name}`} aria-invalid={!validQuantity(line.quantity)}
        value={line.quantity || ''} onChange={(e) => set(Number(e.target.value))}
        className="w-14 h-11 text-center text-base font-semibold tabular-nums outline-none focus:bg-emerald-50 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
      />
      <button type="button" aria-label={`Tambah ${line.name}`} className={step} onClick={() => set(Math.min(line.quantity + 1, 9999))}><Plus className="w-4 h-4" /></button>
    </div>
  );
};

const Photo: React.FC<{ src?: string }> = ({ src }) => (
  <span className="w-14 h-14 shrink-0 rounded-xl overflow-hidden bg-[#F3EDE3] inline-flex items-center justify-center text-[#AEA498]">
    {src ? <img src={src} alt="" loading="lazy" className="w-full h-full object-cover" /> : <Package className="w-6 h-6" aria-hidden="true" />}
  </span>
);

interface ShopProps { data: ReadyReseller; catalog: ResellerItem[]; lines: ResellerLine[]; onChange: SetLines; onOpenCart: () => void }

export const ResellerShop: React.FC<ShopProps> = ({ data, catalog, lines, onChange, onOpenCart }) => {
  const [query, setQuery] = useState('');
  const byKey = useMemo(() => new Map(catalog.map((i) => [itemKey(i), i])), [catalog]);
  const chosen = new Map(lines.map((l) => [itemKey(l), l]));
  const q = query.trim().toLowerCase();
  const shown = catalog.filter((i) => i.name.toLowerCase().includes(q));
  const starter = data.starter.flatMap((s) => {
    const item = byKey.get(itemKey(s));
    return item ? [{ product_id: s.product_id, variant_id: s.variant_id, name: item.name, quantity: s.quantity }] : [];
  });
  const fill = () => {
    if (lines.length && !confirm('Ganti isi keranjang sekarang dengan Paket Starter Reseller?')) return;
    onChange(starter);
    onOpenCart();
  };

  return (
    <div className="space-y-4">
      {starter.length > 0 && (
        <section className={`${TILE} bg-emerald-50 border-emerald-200`}>
          <h2 className={TITLE}>Paket Starter Reseller</h2>
          <p className={MUTED}>{starter.length} jenis barang, {formatRupiah(cartSummary(starter, catalog, false).total)}. Jumlah dan isinya bebas Anda ubah di keranjang.</p>
          <button type="button" onClick={fill} className={`${PRIMARY} max-sm:w-full`}>Isi paket starter</button>
        </section>
      )}
      <label className="flex items-center gap-2 rounded-xl border border-[#E5DDD2] bg-white px-3 focus-within:border-emerald-600">
        <Search className="w-4 h-4 text-emerald-700 shrink-0" aria-hidden="true" />
        <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cari barang" aria-label="Cari barang" className="w-full min-h-12 bg-transparent text-base outline-none" />
      </label>
      <p className={MUTED}>Harga eceran resmi. Jumlah akhir dikonfirmasi admin.</p>
      {!shown.length && <p className={MUTED}>{catalog.length ? 'Tidak ada barang yang cocok.' : 'Memuat barang…'}</p>}
      <ul className="grid sm:grid-cols-2 gap-3">
        {shown.map((item) => {
          const line = chosen.get(itemKey(item));
          return (
            <li key={itemKey(item)} data-barang={item.name} className="rounded-2xl border border-[#EAE3D8] bg-white p-3 flex flex-wrap items-center gap-3 min-w-0">
              <Photo src={item.image} />
              <div className="flex-1 min-w-32">
                <p className="text-sm font-semibold break-words">{item.name}</p>
                <p className={MUTED}>{formatRupiah(item.price)}</p>
              </div>
              {line ? <Quantity line={line} lines={lines} onChange={onChange} />
                : <button type="button" aria-label={`Masukkan ${item.name}`} onClick={() => onChange(withQuantity(lines, item, 1))} className={PLAIN}><Plus className="w-4 h-4" aria-hidden="true" />Masukkan</button>}
            </li>
          );
        })}
      </ul>
    </div>
  );
};

interface CartProps extends Omit<ShopProps, 'onOpenCart'> {
  note: string;
  onNote: (note: string) => void;
  editing: boolean;
  /** Masih ada pengajuan lain yang belum dikirim. */
  blocked: boolean;
  busy: boolean;
  onSend: () => void;
  onCancelEdit: () => void;
  onOpenShop: () => void;
}

export const ResellerCart: React.FC<CartProps> = ({ data, catalog, lines, onChange, note, onNote, editing, blocked, busy, onSend, onCancelEdit, onOpenShop }) => {
  const { total, dp, shortOf, unavailable } = cartSummary(lines, catalog, data.first);
  const prices = new Map<string, ResellerItem>(catalog.map((i) => [itemKey(i), i]));
  const gone = new Set(unavailable.map(itemKey));
  const reason = !lines.length ? '' : blocked ? 'Pengajuan sebelumnya belum selesai. Kirim lagi setelah barangnya dikirim.'
    : !catalog.length ? 'Memuat harga…'
    : gone.size ? 'Hapus dulu barang yang tidak dijual lagi.'
    : lines.some((l) => !validQuantity(l.quantity)) ? 'Isi jumlah dari 1 sampai 9.999.'
    : shortOf ? `Pengajuan pertama minimal ${formatRupiah(5_000_000)}. Kurang ${formatRupiah(shortOf)}.` : '';

  if (!lines.length && !editing) return (
    <section className={`${TILE} text-center`}>
      <p className={MUTED}>Keranjang titipan masih kosong.</p>
      <button type="button" onClick={onOpenShop} className={PRIMARY}>Pilih barang</button>
    </section>
  );
  return (
    <section className={TILE} aria-label="Keranjang titipan">
      <h2 className={TITLE}>{editing ? 'Ubah pengajuan' : 'Keranjang titipan'}</h2>
      <ul className="divide-y divide-[#EFE8DD]">
        {lines.map((line) => {
          const item = prices.get(itemKey(line));
          return (
            <li key={itemKey(line)} data-baris={line.name} className="py-3 flex flex-wrap items-center gap-3">
              <Photo src={item?.image} />
              <div className="flex-1 min-w-32">
                <p className="text-sm font-semibold break-words">{line.name}</p>
                <p className={MUTED}>{item ? `${formatRupiah(item.price)} · ${formatRupiah(item.price * line.quantity)}` : catalog.length ? <strong className="text-rose-700">Tidak dijual lagi</strong> : 'Memuat harga…'}</p>
              </div>
              <div className="flex items-center gap-1 max-sm:ml-auto">
                {!(catalog.length && gone.has(itemKey(line))) && <Quantity line={line} lines={lines} onChange={onChange} />}
                <button type="button" aria-label={`Hapus ${line.name}`} onClick={() => onChange(without(lines, line))} className={`${DANGER} w-11 px-0`}><Trash2 className="w-4 h-4" /></button>
              </div>
            </li>
          );
        })}
      </ul>
      <button type="button" onClick={onOpenShop} className={PLAIN}><Plus className="w-4 h-4" aria-hidden="true" />Tambah barang</button>
      <Field label="Catatan untuk admin (boleh kosong)" multiline rows={2} maxLength={500} value={note} onValue={onNote} />
      <div>
        <p className="text-lg font-bold">Total {formatRupiah(total)}</p>
        <p className={MUTED}>{data.first ? <>Perkiraan DP 20%: <strong>{formatRupiah(dp)}</strong>. DP dibayar setelah admin menyetujui.</> : 'Bila saldo DP perlu ditambah, jumlahnya tampil setelah admin menyetujui.'}</p>
        <p className={MUTED}>Jumlah akhir dikonfirmasi admin</p>
      </div>
      {reason && <p role="status" id="alasan-kirim" className={WARN}>{reason}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" aria-busy={busy} disabled={busy || !lines.length || !!reason} aria-describedby={reason ? 'alasan-kirim' : undefined} onClick={onSend} className={`${PRIMARY} max-sm:w-full`}>
          {busy ? 'Mengirim…' : editing ? 'Simpan perubahan' : 'Kirim pengajuan'}
        </button>
        {editing && <button type="button" disabled={busy} onClick={onCancelEdit} className={`${PLAIN} max-sm:w-full`}>Batal mengubah</button>}
      </div>
    </section>
  );
};
