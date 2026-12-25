import React, { useEffect, useId, useState } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { ChevronDown, MapPin, Package, PawPrint, QrCode } from 'lucide-react';
import { Customer, PetData } from '../types';
import { customerAuth, saveError } from '../lib/customerAuth';
import { groupOrders, orderStatus, type MyOrder, type OrderRow } from '../lib/orders';
import { showsOn, usePetKinds, type PetKinds, type TagKind } from '../lib/petTags';
import { formatRupiah, maskPhoneNumber } from '../lib/utils';

interface CustomerProfileProps {
  customer: Customer;
  onAddressSaved: (address: Pick<Customer, 'address' | 'province' | 'city' | 'postcode'>) => void;
  onOpenPet: (page: TagKind, index: number) => void;
  /** Berubah sesudah memesan, supaya riwayat dimuat ulang. */
  lastOrderId?: string;
}

const TILE = 'rounded-[22px] border border-[#EAE3D8] bg-white p-4 sm:p-5 min-w-0';
const TITLE = 'font-editorial text-lg font-semibold text-[#262320] leading-tight';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';
const RISE = {
  hidden: { opacity: 0, y: 16 },
  show: { opacity: 1, y: 0, transition: { duration: 0.45, ease: [0.16, 1, 0.3, 1] as const } },
};

const TAGS = [
  { page: 'lost_found', label: 'Lost & Found', Icon: QrCode, color: 'bg-[#1E5186]/10 text-[#1E5186] hover:bg-[#1E5186] hover:text-white' },
  { page: 'passport', label: 'Passport', Icon: PawPrint, color: 'bg-[#BD7858]/15 text-[#8A3C12] hover:bg-[#9F4716] hover:text-white' },
] as const;

const TagButtons: React.FC<{ pages: readonly TagKind[]; petName?: string; onOpen: (page: TagKind) => void }> = ({ pages, petName, onOpen }) => (
  <div className="flex flex-wrap gap-2">
    {TAGS.filter((tag) => pages.includes(tag.page)).map(({ page, label, Icon, color }) => (
      <motion.button
        key={page}
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={() => onOpen(page)}
        aria-label={petName ? `${label}, ${petName}` : undefined}
        className={`flex-1 min-h-11 px-3 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${color} ${FOCUS}`}
      >
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        {label}
      </motion.button>
    ))}
  </div>
);

const PetTile: React.FC<{ pet: PetData; kinds: PetKinds; className: string; onOpen: (page: TagKind) => void }> = ({ pet, kinds, className, onOpen }) => {
  const [broken, setBroken] = useState(false);
  const pages = kinds === undefined ? [] : TAGS.map((tag) => tag.page).filter((page) => showsOn(kinds, pet.id ?? '', page));
  return (
    <motion.section variants={RISE} whileHover={{ y: -4 }} className={`${TILE} flex flex-col gap-3 ${className}`}>
      <div className={`flex-1 rounded-2xl bg-[#F3EDE3] overflow-hidden relative flex items-center justify-center text-[#AEA498] ${className.startsWith('col-span-2') ? 'min-h-48' : 'min-h-36'}`}>
        {pet.photoUrl && !broken ? (
          <img
            src={pet.photoUrl}
            alt=""
            onError={() => setBroken(true)}
            className={`absolute inset-0 w-full h-full object-cover ${pet.photoUrl.includes('Screenshot') ? 'scale-[2.2] object-[50%_33%]' : ''}`}
          />
        ) : (
          <PawPrint className="w-9 h-9" aria-hidden="true" />
        )}
      </div>
      <h3 className={`${TITLE} line-clamp-2 break-words`} title={pet.name}>{pet.name}</h3>
      <div className="min-h-11">
        <TagButtons pages={pages} petName={pet.name} onOpen={onOpen} />
      </div>
    </motion.section>
  );
};

const FIELDS = [
  { key: 'address', label: 'Alamat lengkap', required: true, span: 'col-span-2' },
  { key: 'province', label: 'Provinsi', required: true, span: '' },
  { key: 'city', label: 'Kota / Kabupaten', required: true, span: '' },
  { key: 'postcode', label: 'Kode pos', required: false, span: 'col-span-2' },
] as const;

const AddressTile: React.FC<Pick<CustomerProfileProps, 'customer' | 'onAddressSaved'>> = ({ customer, onAddressSaved }) => {
  const id = useId();
  const reduced = useReducedMotion();
  const current = { address: customer.address ?? '', province: customer.province ?? '', city: customer.city ?? '', postcode: customer.postcode ?? '' };
  const [form, setForm] = useState<typeof current | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [closed, setClosed] = useState<'batal' | 'tersimpan' | null>(null);

  const close = (how: 'batal' | 'tersimpan') => { setForm(null); setChecked(false); setError(''); setClosed(how); };

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!form || saving) return;
    setChecked(true);
    if (FIELDS.some((f) => f.required && !form[f.key].trim())) return;
    const address = { address: form.address.trim(), province: form.province.trim(), city: form.city.trim(), postcode: form.postcode.trim() };
    setSaving(true);
    setError('');
    try {
      const { data, error: failed } = await customerAuth.from('customers').update(address).eq('id', customer.id).select('id');
      if (failed) throw new Error(saveError(failed));
      if (!data?.length) throw new Error('Data pelanggan tidak ditemukan.');
      onAddressSaved(address);
      close('tersimpan');
    } catch (e) {
      setError(`Alamat gagal disimpan. ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.section variants={RISE} className={`${TILE} col-span-2 lg:col-start-1 lg:row-start-2`}>
      <div className="flex items-center justify-between gap-3">
        <h3 className={`${TITLE} flex items-center gap-2`}>
          <MapPin className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
          Alamat kirim
        </h3>
        {!form && (
          <button type="button" autoFocus={closed !== null} onClick={() => { setForm(current); setClosed(null); }} className={`min-h-11 px-3 rounded-xl text-xs font-bold text-emerald-700 hover:bg-emerald-50 cursor-pointer transition-colors ${FOCUS}`}>
            Ubah
          </button>
        )}
      </div>
      <p role="status" className="text-xs font-semibold text-emerald-700">{closed === 'tersimpan' ? 'Alamat tersimpan' : ''}</p>
      {form ? (
        <motion.form
          noValidate
          onSubmit={save}
          initial={reduced ? false : { opacity: 0, height: 0 }}
          animate={{ opacity: 1, height: 'auto' }}
          transition={{ duration: 0.28 }}
          className="overflow-hidden"
        >
          <div className="grid grid-cols-2 gap-3 pt-3 px-0.5">
            {FIELDS.map(({ key, label, required, span }) => {
              const invalid = checked && required && !form[key].trim();
              const props = {
                id: id + key,
                value: form[key],
                'aria-invalid': invalid,
                'aria-describedby': invalid ? `${id + key}-salah` : undefined,
                onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [key]: e.target.value }),
                className: `w-full px-3 py-2.5 bg-[#FBF9F6] border rounded-xl text-sm text-[#262320] outline-none focus:ring-2 focus:ring-emerald-600/30 focus:border-emerald-600 ${invalid ? 'border-rose-400' : 'border-[#E5DDD2]'}`,
              };
              return (
                <div key={key} className={span}>
                  <label htmlFor={id + key} className="block text-xs font-semibold text-[#4B453F] mb-1">{label}</label>
                  {key === 'address' ? <textarea rows={3} autoFocus {...props} /> : <input type="text" {...props} />}
                  {invalid && <p id={`${id + key}-salah`} className="text-xs text-rose-700 mt-1">{label} wajib diisi</p>}
                </div>
              );
            })}
          </div>
          {error && <p role="alert" className="text-xs text-rose-700 mt-3">{error}</p>}
          <div className="flex gap-2 pt-3 pb-1 px-0.5">
            <button type="submit" disabled={saving} className={`flex-1 min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
            <button type="button" onClick={() => close('batal')} disabled={saving} className={`min-h-11 px-4 rounded-xl border border-[#E5DDD2] text-sm font-semibold text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
              Batal
            </button>
          </div>
        </motion.form>
      ) : (
        <p className="text-sm text-[#6B635A] leading-relaxed mt-1 break-words">
          {[customer.address, customer.city, customer.province, customer.postcode].filter(Boolean).join(', ') || 'Belum diisi'}
        </p>
      )}
    </motion.section>
  );
};

const OrdersTile: React.FC<{ lastOrderId?: string }> = ({ lastOrderId }) => {
  const reduced = useReducedMotion();
  const [orders, setOrders] = useState<MyOrder[] | 'gagal' | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);

  useEffect(() => {
    let current = true;
    customerAuth.rpc('my_orders').then(({ data, error }) => {
      if (error) console.warn('Riwayat pesanan belum bisa dibaca:', error.message);
      if (current) setOrders(error ? 'gagal' : groupOrders(data as OrderRow[]));
    });
    return () => { current = false; };
  }, [attempt, lastOrderId]);

  if (!orders || orders.length === 0) return null;
  return (
    <motion.section variants={RISE} initial={reduced ? false : 'hidden'} animate="show" className={`${TILE} col-span-full`}>
      <h3 className={`${TITLE} flex items-center gap-2 mb-2`}>
        <Package className="w-5 h-5 text-emerald-700 shrink-0" aria-hidden="true" />
        Riwayat pesanan
      </h3>
      {orders === 'gagal' ? (
        <div className="flex flex-wrap items-center gap-3 text-sm text-[#6B635A]">
          <p>Riwayat pesanan belum bisa dimuat.</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className={`min-h-11 px-3 rounded-xl text-xs font-bold text-emerald-700 hover:bg-emerald-50 cursor-pointer ${FOCUS}`}>
            Coba lagi
          </button>
        </div>
      ) : (
        <ul className="divide-y divide-[#EFE9DF]">
          {orders.map((order) => {
            const open = openId === order.id;
            return (
              <li key={order.id}>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenId(open ? null : order.id)}
                  className={`w-full py-3 flex items-center gap-3 text-left cursor-pointer rounded-lg ${FOCUS}`}
                >
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm font-semibold text-[#262320] truncate">{order.code || 'Pesanan'}</span>
                    <span className="block text-xs text-[#6B635A]">
                      {new Date(order.createdAt).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </span>
                  </span>
                  <span className="text-right shrink-0">
                    <span className="block text-sm font-semibold text-[#262320] tabular-nums">{formatRupiah(order.total)}</span>
                    <span className="block text-xs text-emerald-800">{orderStatus(order.status)}</span>
                  </span>
                  <ChevronDown className={`w-4 h-4 shrink-0 text-[#8E857B] transition-transform motion-reduce:transition-none ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
                </button>
                <AnimatePresence initial={false}>
                  {open && (
                    <motion.div
                      initial={reduced ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={reduced ? undefined : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.25 }}
                      className="overflow-hidden"
                    >
                      <ul className="mb-3 rounded-2xl bg-[#FBF9F6] px-4 py-3 space-y-2 text-xs text-[#4B453F]">
                        {order.items.length === 0 && <li>Rincian barang tidak tercatat.</li>}
                        {order.items.map((item, i) => (
                          <li key={i} className="flex justify-between gap-3">
                            <span className="min-w-0 break-words">{item.name} × {item.quantity}</span>
                            <span className="shrink-0 tabular-nums">{formatRupiah(item.price * item.quantity)}</span>
                          </li>
                        ))}
                      </ul>
                    </motion.div>
                  )}
                </AnimatePresence>
              </li>
            );
          })}
        </ul>
      )}
    </motion.section>
  );
};

// Layar lebar: sapaan dan alamat di kiri, anabul mengisi dua kolom kanan. HP: dua kolom.
const petSpan = (index: number, count: number) => {
  if (count === 1) return 'col-span-2 lg:row-span-2';
  if (count === 2) return 'lg:col-span-2';
  return index === 0 && count % 2 ? `col-span-2 ${count === 3 ? '' : 'lg:col-span-1'}` : '';
};

export const CustomerProfile: React.FC<CustomerProfileProps> = ({ customer, onAddressSaved, onOpenPet, lastOrderId }) => {
  const kinds = usePetKinds(customer.id);
  const reduced = useReducedMotion();
  const pets: PetData[] = Array.isArray(customer.pets) ? customer.pets : [];

  return (
    <MotionConfig reducedMotion="user">
    <main className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
      <motion.div
        initial={reduced ? false : 'hidden'}
        animate="show"
        variants={{ show: { transition: { staggerChildren: 0.06 } } }}
        className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4"
      >
        <motion.section variants={RISE} className="col-span-2 rounded-[22px] border border-[#E5DDD2] bg-[#F3EDE3] p-5 sm:p-6 min-w-0 flex items-center gap-4">
          <span className="w-14 h-14 rounded-full bg-emerald-700 text-white font-editorial text-2xl font-semibold flex items-center justify-center shrink-0" aria-hidden="true">
            {(customer.name || '?').trim().charAt(0).toUpperCase()}
          </span>
          <div className="min-w-0">
            <p className="text-sm text-[#6B635A]">Halo,</p>
            <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#262320] leading-tight break-words">{customer.name}</h2>
            <p className="text-sm text-[#6B635A] mt-1">
              {maskPhoneNumber(customer.phone)} · {customer.is_reseller ? 'Reseller' : 'Pelanggan normal'}
            </p>
          </div>
        </motion.section>

        {pets.map((pet, i) => (
          <PetTile key={pet.id ?? i} pet={pet} kinds={kinds} className={petSpan(i, pets.length)} onOpen={(page) => onOpenPet(page, i)} />
        ))}
        {pets.length === 0 && (
          <motion.section variants={RISE} className={`${TILE} col-span-2 lg:row-span-2 flex flex-col justify-between gap-4`}>
            <div>
              <h3 className={TITLE}>Belum ada anabul</h3>
              <p className="text-sm text-[#6B635A] mt-1">Buat halaman untuk tag QR anabul Anda.</p>
            </div>
            <TagButtons pages={['lost_found', 'passport']} onOpen={(page) => onOpenPet(page, 0)} />
          </motion.section>
        )}

        <AddressTile customer={customer} onAddressSaved={onAddressSaved} />
        <OrdersTile lastOrderId={lastOrderId} />
      </motion.div>
    </main>
    </MotionConfig>
  );
};
