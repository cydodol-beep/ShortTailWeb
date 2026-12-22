import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAuth } from '../../lib/auth';
import { useCart } from '../../lib/cart';
import { customerMessage, isComplete, type Profile, type ShippingOption } from '../../lib/customer';
import { formatRupiah } from '../../lib/format';
import { PAYMENT_LABEL } from '../../lib/orders';
import type { Receipt } from '../../lib/receipt';
import { whatsappLink, type StoreProduct } from '../../lib/store';
import { supabase } from '../../lib/supabase';
import { AuthForm, ProfileForm, type ProfileState } from './Account';
import { CartLine, Notes, type SaveNotes } from './CartDrawer';
import { field, primaryBtn, secondaryBtn, StoreDialog, StoreError } from './parts';
import { appPath } from '../../seo/site';
import { BrandLoader, Spinner } from '../BrandLoader';

type Pay = 'bank_transfer' | 'qris' | 'cod';
interface Preview {
  subtotal: number;
  tax_rate: number;
  tax: number;
  shipping_fee: number;
  etd_min: number | null;
  etd_max: number | null;
  cod_fee: number;
  total: number;
  payments: Pay[];
}
const PAY_HINT: Record<Pay, string> = {
  bank_transfer: 'Nomor rekening tampil setelah pesanan dibuat.',
  qris: 'Kode QRIS tampil setelah pesanan dibuat.',
  cod: 'Bayar ke kurir saat barang tiba.',
};

const STEPS = ['Keranjang tersimpan', 'Masuk atau daftar', 'Lengkapi profil', 'Periksa dan bayar'];

function Steps({ current }: { current: number }) {
  return (
    <ol className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
      {STEPS.map((s, i) => (
        <li key={s} aria-current={i === current ? 'step' : undefined} className={i === current ? 'font-bold text-green-deep' : i < current ? 'text-green-deep' : 'text-ink-muted'}>
          {i < current ? '✓ ' : `${i + 1}. `}
          {s}
        </li>
      ))}
    </ol>
  );
}

/** Tujuan yang cocok dengan alamat pelanggan: kotanya dulu, lalu tarif seprovinsi. */
function matchDestination(options: ShippingOption[], profile: Profile): string {
  const plain = (s: string | null) => (s ?? '').toLowerCase().replace(/^(kota|kabupaten|kab\.?|provinsi)\s+/, '').trim();
  const sameProvince = options.filter((o) => plain(o.province_name) === plain(profile.province));
  const best = sameProvince.find((o) => o.city_name && plain(o.city_name) === plain(profile.city)) ?? sameProvince.find((o) => !o.city_code);
  return best ? destKey(best) : '';
}
const destKey = (o: ShippingOption) => `${o.province_code}|${o.city_code ?? ''}`;

export function CheckoutDialog({ products, state, onOrdered, onShowOrders, onClose }: { products: StoreProduct[]; state: ProfileState; onOrdered: () => void; onShowOrders: () => void; onClose: () => void }) {
  const { loading, session } = useAuth();
  const [editing, setEditing] = useState(false);
  const [orderId, setOrderId] = useState<string | null>(null);
  const { profile } = state;

  if (orderId) return <Ordered orderId={orderId} onClose={onClose} />;
  if (session && !state.loading && isComplete(profile) && !editing) {
    return (
      <Review
        products={products}
        profile={profile}
        onEdit={() => setEditing(true)}
        onShowOrders={onShowOrders}
        onClose={onClose}
        onOrdered={(id) => {
          setOrderId(id);
          onOrdered();
        }}
      />
    );
  }
  let step = 1;
  let body: ReactNode;
  if (loading || (session && state.loading)) body = <BrandLoader label="Memuat akun…" />;
  else if (!session) body = <AuthForm next="checkout=1" />;
  else {
    step = 2;
    body = (
      <>
        <StoreError message={state.error} />
        <ProfileForm
          key={profile?.id ?? 'baru'}
          profile={profile}
          onCancel={editing ? () => setEditing(false) : undefined}
          onSaved={async () => {
            await state.reload();
            setEditing(false);
          }}
        />
      </>
    );
  }
  return (
    <StoreDialog wide title="Checkout" onClose={onClose}>
      <div className="flex flex-col gap-6">
        <Steps current={step} />
        {body}
      </div>
    </StoreDialog>
  );
}

function Review({ products, profile, onEdit, onOrdered, onShowOrders, onClose }: { products: StoreProduct[]; profile: Profile; onEdit: () => void; onOrdered: (orderId: string) => void; onShowOrders: () => void; onClose: () => void }) {
  const { cart, loading, loadError, notice, refresh } = useCart();
  const [options, setOptions] = useState<ShippingOption[] | null>(null);
  const [mode, setMode] = useState<'quote' | 'pickup'>('quote');
  const [methodId, setMethodId] = useState('');
  const [dest, setDest] = useState('');
  const [pay, setPay] = useState<Pay | ''>('');
  const [preview, setPreview] = useState<Preview | null>(null);
  // Selama dihitung ulang, rincian lama tetap tampil tetapi pesanan belum bisa dikirim.
  const [counting, setCounting] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // Satu kunci selama layar ini terbuka: kirim ulang setelah koneksi putus tidak membuat pesanan kedua.
  const key = useRef(crypto.randomUUID());
  const sending = useRef(false);
  const saveNotes = useRef<SaveNotes | null>(null);

  useEffect(() => {
    let active = true;
    void supabase?.rpc('web_shipping_options').then(({ data, error: e }) => {
      if (!active) return;
      const rows = (data ?? []) as ShippingOption[];
      if (e) setPreviewError(customerMessage(e));
      setOptions(rows);
      // Dahulukan kurir yang melayani alamat ini.
      const first = rows.find((o) => matchDestination(rows.filter((x) => x.method_id === o.method_id), profile)) ?? rows[0];
      if (!first) return setMode('pickup');
      setMethodId(first.method_id);
      setDest(matchDestination(rows.filter((x) => x.method_id === first.method_id), profile));
    });
    return () => {
      active = false;
    };
  }, [profile]);

  const methods = useMemo(() => [...new Map((options ?? []).map((o) => [o.method_id, o.method_name]))], [options]);
  const destinations = useMemo(() => (options ?? []).filter((o) => o.method_id === methodId), [options, methodId]);
  const [provinceCode, cityCode] = dest.split('|');
  const target = destinations.find((o) => destKey(o) === dest);
  const ready = mode === 'pickup' || Boolean(methodId && provinceCode);
  const shipping = useMemo(
    () => ({
      p_shipping_mode: mode,
      p_shipping_method_id: mode === 'quote' ? methodId : null,
      p_province_code: mode === 'quote' ? provinceCode : null,
      p_city_code: mode === 'quote' && cityCode ? cityCode : null,
      p_payment_method: pay || null,
    }),
    [mode, methodId, provinceCode, cityCode, pay],
  );

  useEffect(() => {
    setPreviewError(null);
    if (!supabase || !ready || !options || cart.items.length === 0) {
      setPreview(null);
      return;
    }
    let active = true;
    setCounting(true);
    void supabase.rpc('web_checkout_preview', shipping).then(({ data, error: e }) => {
      if (!active) return;
      setCounting(false);
      if (e) {
        setPreview(null);
        return setPreviewError(customerMessage(e));
      }
      const p = data as Preview;
      setPreview(p);
      if (pay && !p.payments.includes(pay)) setPay('');
      else if (!pay && p.payments.length === 1) setPay(p.payments[0]);
    });
    return () => {
      active = false;
    };
  }, [shipping, ready, options, cart, pay]);

  async function onSubmit() {
    // Klik ganda bisa tiba sebelum tombolnya sempat nonaktif.
    if (sending.current) return;
    sending.current = true;
    setBusy(true);
    await placeOrder();
    setBusy(false);
    sending.current = false;
  }

  async function placeOrder() {
    if (!supabase || !preview || !pay) return;
    setError(null);
    const unsaved = await saveNotes.current?.();
    if (unsaved) {
      setError(`Catatan belum tersimpan. ${unsaved}`);
      return;
    }
    const { data, error: e } = await supabase.rpc('web_checkout', { ...shipping, p_idempotency_key: key.current, p_expected_total: preview.total });
    if (!e) {
      onOrdered(data as string);
      return;
    }
    setError(customerMessage(e));
    // Stok, harga, atau keranjang berubah: tampilkan keadaan terbaru. Isi keranjang tidak hilang.
    if (e.code?.startsWith('CT')) void refresh();
  }

  const blocked = cart.items.some((i) => i.state !== 'ok');
  if (loading || cart.items.length === 0) {
    return (
      <StoreDialog wide title="Checkout" onClose={onClose}>
        {loading ? (
          <BrandLoader label="Memuat keranjang…" />
        ) : (
          <div className="flex flex-col items-start gap-4">
            <StoreError message={error ?? loadError} />
            <p>Keranjang kosong. Jika baru saja membuat pesanan, periksa di Pesanan saya.</p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={onClose} className={primaryBtn}>
                Lihat produk
              </button>
              <button type="button" onClick={onShowOrders} className={secondaryBtn}>
                Pesanan saya
              </button>
            </div>
          </div>
        )}
      </StoreDialog>
    );
  }

  const radio = (on: boolean) => `flex min-h-12 cursor-pointer items-center gap-4 rounded-2xl border-2 px-4 py-2 text-sm ${on ? 'border-green bg-green-soft' : 'border-line hover:border-line'}`;
  const row = 'flex justify-between gap-4';
  return (
    <StoreDialog
      wide
      title="Checkout"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <StoreError message={error} />
          {blocked && <p className="text-sm font-medium text-amber-900">Sesuaikan dulu barang yang ditandai.</p>}
          <button type="button" disabled={busy || blocked || counting || !preview || !pay} onClick={() => void onSubmit()} className={`${primaryBtn} w-full`}>
            {busy && <Spinner />}
            {busy ? 'Membuat pesanan…' : !ready ? 'Pilih tujuan pengiriman' : preview && !pay ? 'Pilih cara bayar' : preview && !counting ? `Buat Pesanan · ${formatRupiah(preview.total)}` : previewError ? 'Total belum bisa dihitung' : 'Menghitung total…'}
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-6">
        <Steps current={3} />
        {notice && (
          <p role="status" className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">
            {notice}
          </p>
        )}
        <section className="flex flex-col gap-2">
          <h3 className="text-lg font-bold">Barang</h3>
          <ul className="flex flex-col divide-y divide-line">
            {cart.items.map((item) => (
              <CartLine key={item.id} item={item} product={products.find((p) => p.id === item.product_id)} />
            ))}
          </ul>
          <Notes saveNow={saveNotes} />
        </section>

        <section className="flex flex-col gap-2">
          <h3 className="text-lg font-bold">Penerima</h3>
          <div className="rounded-2xl bg-cream p-4 text-sm">
            <p className="font-semibold">
              {profile.name} · {profile.phone}
            </p>
            <p>
              {profile.address}, {profile.city}, {profile.province} {profile.postcode}
            </p>
            <button type="button" onClick={onEdit} className="min-h-12 font-semibold text-green-deep underline">
              Ubah data
            </button>
          </div>
        </section>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-lg font-bold">Pengiriman</legend>
          {methods.length > 0 && (
            <label className={radio(mode === 'quote')}>
              <input type="radio" name="kirim" checked={mode === 'quote'} onChange={() => setMode('quote')} className="size-5 accent-green" />
              Kirim ke alamat
            </label>
          )}
          <label className={radio(mode === 'pickup')}>
            <input type="radio" name="kirim" checked={mode === 'pickup'} onChange={() => setMode('pickup')} className="size-5 accent-green" />
            Ambil di toko
          </label>
          {options && methods.length === 0 && <p className="text-sm text-ink-muted">Pengiriman kurir belum tersedia.</p>}
          {mode === 'quote' && methods.length > 0 && (
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="flex flex-col gap-2 text-sm font-semibold">
                Kurir
                <select
                  value={methodId}
                  onChange={(e) => {
                    setMethodId(e.target.value);
                    setDest(matchDestination((options ?? []).filter((o) => o.method_id === e.target.value), profile));
                  }}
                  className={`${field} font-normal`}
                >
                  {methods.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex flex-col gap-2 text-sm font-semibold">
                Tujuan
                <select value={dest} onChange={(e) => setDest(e.target.value)} className={`${field} font-normal`}>
                  <option value="">Pilih tujuan</option>
                  {destinations.map((o) => (
                    <option key={destKey(o)} value={destKey(o)}>
                      {o.city_name ? `${o.city_name}, ${o.province_name}` : `${o.province_name} (semua kota)`}
                    </option>
                  ))}
                </select>
              </label>
              {target && (
                <p className="text-sm text-ink-muted sm:col-span-2">
                  Dikirim ke: {profile.address}, {target.city_name ?? profile.city}, {target.province_name}
                </p>
              )}
              {!dest && (
                <p className="text-sm text-ink-muted sm:col-span-2">
                  Kota Anda tidak ada di daftar?{' '}
                  <a
                    href={whatsappLink(`Halo Admin ShortTail.id, saya mau pesan tetapi ongkir ke ${profile.city}, ${profile.province} belum tersedia di toko online.`)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex min-h-12 items-center font-semibold text-green-deep underline"
                  >
                    Tanya admin lewat WhatsApp
                  </a>
                  . Keranjang Anda tetap tersimpan.
                </p>
              )}
            </div>
          )}
          <StoreError message={previewError} />
          {previewError && (
            <button type="button" onClick={() => void refresh()} className={`${secondaryBtn} self-start`}>
              Coba lagi
            </button>
          )}
        </fieldset>

        {preview && (
          <>
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-2 text-lg font-bold">Cara bayar</legend>
              {preview.payments.length === 0 && <p className="text-sm">Belum ada cara bayar yang aktif. Hubungi admin lewat WhatsApp.</p>}
              {preview.payments.map((p) => (
                <label key={p} className={radio(pay === p)}>
                  <input type="radio" name="bayar" checked={pay === p} onChange={() => setPay(p)} className="size-5 accent-green" />
                  <span className="flex flex-col">
                    <span className="font-semibold">{PAYMENT_LABEL[p]}</span>
                    <span className="text-ink-muted">{PAY_HINT[p]}</span>
                  </span>
                </label>
              ))}
            </fieldset>
            <section aria-label="Rincian total" className="flex flex-col gap-2 rounded-2xl bg-cream p-4 text-sm tabular-nums">
              <p className={row}>
                <span>Subtotal</span>
                <span>{formatRupiah(preview.subtotal)}</span>
              </p>
              {preview.tax_rate > 0 && (
                <p className={row}>
                  <span>PPN {preview.tax_rate}%</span>
                  <span>{formatRupiah(preview.tax)}</span>
                </p>
              )}
              {mode === 'quote' && (
                <p className={row}>
                  <span>
                    Ongkos kirim
                    {preview.etd_max ? ` (${preview.etd_min === preview.etd_max ? '' : `${preview.etd_min}–`}${preview.etd_max} hari)` : ''}
                  </span>
                  <span>{preview.shipping_fee > 0 ? formatRupiah(preview.shipping_fee) : 'Gratis'}</span>
                </p>
              )}
              {preview.cod_fee > 0 && (
                <p className={row}>
                  <span>Biaya COD</span>
                  <span>{formatRupiah(preview.cod_fee)}</span>
                </p>
              )}
              <p className={`${row} pt-2 text-base font-bold`}>
                <span>Total</span>
                <span>{formatRupiah(preview.total)}</span>
              </p>
            </section>
          </>
        )}
      </div>
    </StoreDialog>
  );
}

function Ordered({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  useEffect(() => {
    let active = true;
    void supabase?.rpc('public_receipt', { p_order_id: orderId }).then(({ data }) => active && setReceipt(data as Receipt | null));
    return () => {
      active = false;
    };
  }, [orderId]);
  const link = window.location.origin + appPath(`/?receipt=${orderId}`);
  const message = receipt ? `Halo Admin ShortTail.id, saya sudah membuat pesanan ${receipt.number} dengan total ${formatRupiah(receipt.total)}.\n${link}` : `Halo Admin ShortTail.id, saya baru membuat pesanan.\n${link}`;
  return (
    <StoreDialog
      title="Pesanan dibuat"
      onClose={onClose}
      footer={
        <div className="flex flex-col gap-2">
          <a href={whatsappLink(message)} target="_blank" rel="noreferrer" className={`${primaryBtn} w-full`}>
            Konfirmasi ke admin lewat WhatsApp
          </a>
          <a href={appPath(`/?receipt=${orderId}`)} className={`${secondaryBtn} w-full`}>
            Lihat struk
          </a>
        </div>
      }
    >
      <div className="flex flex-col gap-4">
        <p role="status">Terima kasih. Pesanan Anda sudah kami terima.</p>
        {receipt && (
          <>
            <div className="rounded-2xl bg-cream p-4">
              <p className="text-sm text-ink-muted">Nomor pesanan</p>
              <p className="text-lg font-bold">{receipt.number}</p>
              <ul className="mt-2 flex flex-col gap-2 text-sm">
                {receipt.items.map((i, n) => (
                  <li key={n} className="flex justify-between gap-4">
                    <span>
                      {i.quantity} × {i.name}
                      {i.variant ? ` (${i.variant})` : ''}
                    </span>
                    <span className="tabular-nums">{formatRupiah(i.line_total)}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 flex justify-between gap-4 border-t border-line pt-2 font-bold">
                <span>Total</span>
                <span className="tabular-nums">{formatRupiah(receipt.total)}</span>
              </p>
            </div>
            {receipt.payment_method === 'bank_transfer' && receipt.bank && (
              <div className="rounded-2xl border-2 border-green p-4">
                <p className="text-sm text-ink-muted">Transfer ke {receipt.bank.name}</p>
                <p className="select-all text-xl font-bold tabular-nums">{receipt.bank.number}</p>
                {receipt.bank.holder && <p className="text-sm">a.n. {receipt.bank.holder}</p>}
              </div>
            )}
            {receipt.payment_method === 'qris' && receipt.qris && (
              <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-green p-4">
                <img src={receipt.qris.image_url} alt="Kode QRIS untuk pembayaran" className="w-full max-w-64" />
                <p className="text-sm">Pindai, lalu bayar {formatRupiah(receipt.total)}.</p>
              </div>
            )}
            {receipt.payment_method === 'cod' && <p>Siapkan {formatRupiah(receipt.total)} saat barang tiba.</p>}
            {receipt.payment_method !== 'cod' && <p className="text-sm text-ink-muted">Pesanan diproses setelah admin memeriksa pembayaran Anda.</p>}
          </>
        )}
      </div>
    </StoreDialog>
  );
}
