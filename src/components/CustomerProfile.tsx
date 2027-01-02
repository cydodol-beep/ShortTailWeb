import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, MotionConfig, useReducedMotion } from 'motion/react';
import { ChevronDown, Eye, MapPin, Package, PawPrint, Pencil, Plus, QrCode } from 'lucide-react';
import { Customer, PetData } from '../types';
import { useBackClose } from '../lib/backClose';
import { customerAuth, saveError } from '../lib/customerAuth';
import { groupOrders, orderStatus, type MyOrder, type OrderRow } from '../lib/orders';
import { usePetKinds, type TagKind } from '../lib/petTags';
import { compressImageFileToDataUrl } from '../lib/storage';
import { formatRupiah, maskPhoneNumber } from '../lib/utils';
import { Field, focusFirstError, SaveBar } from './Field';
import { Adventure } from './Points';
import type { MyPoints } from '../lib/points';
import { AnabulPassportPage } from '../pages/AnabulPassport';
import { LostAndFoundPage } from '../pages/LostAndFound';

interface CustomerProfileProps {
  customer: Customer;
  onUpdate: (fields: Partial<Customer>) => void;
  /** Berubah sesudah memesan, supaya riwayat dimuat ulang. */
  lastOrderId?: string;
  onShop: () => void;
  onSignOut: () => void;
  /** Hanya untuk reseller Jabodetabek. */
  onOpenReseller?: () => void;
  /** Kartu barang untuk pelanggan yang belum pernah memesan. */
  starters: React.ReactNode[];
  /** Null = program poin tidak berlaku. */
  points: MyPoints | null;
  nickname: string;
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

const TagButtons: React.FC<{ pages: readonly TagKind[]; onOpen: (page: TagKind) => void }> = ({ pages, onOpen }) => (
  <div className="flex flex-wrap gap-2">
    {TAGS.filter((tag) => pages.includes(tag.page)).map(({ page, label, Icon, color }) => (
      <motion.button
        key={page}
        type="button"
        whileTap={{ scale: 0.96 }}
        onClick={() => onOpen(page)}
        className={`flex-1 min-h-11 px-3 rounded-xl text-xs font-bold whitespace-nowrap inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${color} ${FOCUS}`}
      >
        <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
        {label}
      </motion.button>
    ))}
  </div>
);

type Opening = 'edit' | 'lihat';

const PetTile: React.FC<{ pet: PetData; tagged: boolean; loading?: Opening; className: string; onEdit: () => void; onView: () => void; onChange?: () => void }> = ({ pet, tagged, loading, className, onEdit, onView, onChange }) => {
  const [broken, setBroken] = useState<string>();
  const src = pet.photoUrl || pet.image_url;
  const photo = (
    <span className="relative flex w-28 h-28 sm:w-36 sm:h-36 rounded-full overflow-hidden bg-[#F3EDE3] ring-4 ring-[#F3EDE3] items-center justify-center text-[#AEA498]">
    {src && src !== broken ? (
    <img
      src={src}
      alt=""
      onError={() => setBroken(src)}
      className={`absolute inset-0 w-full h-full object-cover ${src.includes('Screenshot') ? 'scale-[2.2] object-[50%_33%]' : ''}`}
    />
  ) : (
    <PawPrint className="w-9 h-9" aria-hidden="true" />
  )}
    </span>
  );
  const name = <h3 className={`${TITLE} max-w-full text-center line-clamp-2 break-words`} title={pet.name}>{pet.name}</h3>;

  if (!tagged) return <motion.section variants={RISE} className={`${TILE} flex flex-col items-center justify-center gap-3 ${className}`}>
    {photo}
    {name}
    {onChange && (
      <button type="button" onClick={onChange} className={`mt-auto w-full max-w-xs min-h-11 px-3 rounded-xl border border-[#E5DDD2] text-[#4B453F] hover:bg-[#F5F1EB] text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${FOCUS}`}>
        <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>Edit foto &amp; nama<span className="sr-only"> {pet.name}</span></span>
      </button>
    )}
  </motion.section>;
  return (
    <motion.section variants={RISE} whileHover={{ y: -4 }} className={`${TILE} relative flex flex-col items-center gap-3 hover:border-emerald-600/40 ${className}`}>
      <button type="button" onClick={onView} aria-label={`Lihat halaman ${pet.name}`} className={`group relative z-10 rounded-full cursor-pointer ${FOCUS}`}>
        {photo}
        <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full bg-white border border-[#EAE3D8] px-2.5 py-1 text-xs font-semibold text-[#262320] inline-flex items-center gap-1.5 group-hover:bg-emerald-700 group-hover:text-white transition-colors">
          <Eye className="w-3.5 h-3.5" aria-hidden="true" />
          {loading === 'lihat' ? 'Memuat…' : 'Lihat'}
        </span>
      </button>
      {name}
      {/* after:inset-0 membuat seluruh kotak, selain foto, ikut membuka formulir. */}
      <button
        type="button"
        onClick={onEdit}
        className={`mt-auto w-full max-w-xs min-h-11 px-3 rounded-xl bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors after:absolute after:inset-0 after:rounded-[22px] ${FOCUS}`}
      >
        <Pencil className="w-4 h-4 shrink-0" aria-hidden="true" />
        {loading === 'edit' ? 'Memuat…' : <span>Edit profil<span className="sr-only"> {pet.name}</span></span>}
      </button>
    </motion.section>
  );
};

/** Jendela bawaan browser: fokus terkunci di dalamnya dan halaman di belakangnya tidak bisa ditekan. */
const Dialog: React.FC<{ label: string; className: string; onClose: () => void; children: React.ReactNode }> = ({ label, className, onClose, children }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [opener] = useState(() => document.activeElement as HTMLElement | null);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    return () => opener?.focus();
  }, [opener]);
  // Tombol yang nonaktif berarti sedang menyimpan: Esc dan tombol Kembali tidak boleh menutupnya.
  const saving = () => !!ref.current?.querySelector('button:disabled');
  useBackClose(true, onClose, saving);
  const holdWhileSaving = (e: React.SyntheticEvent<HTMLDialogElement>) => { if (saving()) e.preventDefault(); };
  return <dialog ref={ref} aria-label={label} onCancel={holdWhileSaving} onClose={onClose} className={className}>{children}</dialog>;
};

/** Tanpa `pet`: menambah anabul. Dengan `pet`: mengubah atau menghapus anabul yang belum punya tag. */
/** `suggestedName` mengisi nama awal; `photoRequired` mewajibkan foto. */
export const PetDialog: React.FC<{ customerId: string; pet?: PetData; linked?: boolean; suggestedName?: string; photoRequired?: boolean; onSaved: (pets: PetData[], message: string) => void; onClose: () => void }> = ({ customerId, pet, linked, suggestedName = '', photoRequired, onSaved, onClose }) => {
  const oldPhoto = pet?.photoUrl || pet?.image_url || '';
  const [name, setName] = useState(pet?.name ?? suggestedName);
  const [photo, setPhoto] = useState(oldPhoto);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<'foto' | 'simpan' | null>(null);
  const [checked, setChecked] = useState(false);
  const [error, setError] = useState('');
  const invalid = checked && !name.trim();
  const noPhoto = photoRequired && !photo;

  const pick = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setBusy('foto');
    setError('');
    try {
      setPhoto(await compressImageFileToDataUrl(file));
    } catch {
      setError('Foto tidak bisa dibaca. Coba foto lain (JPG atau PNG).');
    } finally {
      setBusy(null);
    }
  };

  const store = async (change: (pets: PetData[]) => PetData[], message: string, failure: string) => {
    if (busy) return;
    setBusy('simpan');
    setError('');
    try {
      // Seluruh daftar ikut tersimpan, jadi mulai dari isi database terbaru.
      const { data: fresh, error: unread } = await customerAuth.from('customers').select('pets').eq('id', customerId).maybeSingle();
      if (unread) throw new Error(saveError(unread));
      if (!fresh) throw new Error('Data pelanggan tidak ditemukan.');
      const list: PetData[] = Array.isArray(fresh.pets) ? fresh.pets : [];
      if (pet && !list.some((p) => p.id === pet.id)) throw new Error(`${pet.name} sudah tidak ada di data Anda.`);
      const pets = change(list);
      const { data, error: failed } = await customerAuth.from('customers').update({ pets }).eq('id', customerId).select('id');
      if (failed) throw new Error(saveError(failed));
      if (!data?.length) throw new Error('Data pelanggan tidak ditemukan.');
      onSaved(pets, message);
    } catch (e) {
      setError(`${failure} ${(e as Error).message}`);
      setBusy(null);
    }
  };

  const save = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setChecked(true);
    const newName = name.trim();
    if (!newName || noPhoto) { focusFirstError(event.currentTarget); return; }
    if (pet) {
      // photoUrl lama dibuang supaya hanya satu foto yang tersimpan.
      const newPhoto = photo === oldPhoto ? {} : { photoUrl: undefined, image_url: photo };
      store((pets) => pets.map((p) => (p.id === pet.id ? { ...p, name: newName, ...newPhoto } : p)), `Data ${newName} tersimpan`, 'Anabul gagal disimpan.');
    } else {
      // Bentuk ID dan kolom foto sama dengan anabul yang dibuat di POS.
      const added: PetData = { id: `pet_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`, name: newName, image_url: photo };
      store((pets) => [...pets, added], `${newName} ditambahkan`, 'Anabul gagal disimpan.');
    }
  };

  const title = pet ? 'Edit foto & nama' : 'Tambah anabul';
  if (pet && confirming) return (
    <Dialog key="hapus" label={`Hapus ${pet.name}`} onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[22px] border border-[#EAE3D8] bg-white p-5 space-y-4 backdrop:bg-[#262320]/50">
      <h3 className={`${TITLE} break-words`}>Hapus {pet.name}?</h3>
      <p className="text-sm text-[#6B635A]">Foto dan datanya hilang dari profil Anda dan tidak bisa dikembalikan.</p>
      {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
      <div className="flex gap-2">
        <button type="button" autoFocus onClick={() => { setConfirming(false); setError(''); }} disabled={busy !== null} className={`flex-1 min-h-11 px-4 rounded-xl border border-[#E5DDD2] text-sm font-semibold text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
          Jangan hapus
        </button>
        <button type="button" onClick={() => store((pets) => pets.filter((p) => p.id !== pet.id), `${pet.name} dihapus`, 'Anabul gagal dihapus.')} disabled={busy !== null} aria-busy={busy !== null} className={`flex-1 min-h-11 px-4 rounded-xl bg-rose-700 hover:bg-rose-800 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
          {busy ? 'Menghapus…' : 'Ya, hapus'}
        </button>
      </div>
    </Dialog>
  );

  return (
    <Dialog key="isian" label={title} onClose={onClose} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[22px] border border-[#EAE3D8] bg-white p-5 backdrop:bg-[#262320]/50">
      <form noValidate onSubmit={save} className="space-y-4">
        <h3 className={TITLE}>{title}</h3>
        <label className="flex flex-col items-center gap-2 cursor-pointer rounded-2xl has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-emerald-600">
          <span className="w-28 h-28 rounded-full overflow-hidden bg-[#F3EDE3] flex items-center justify-center text-[#AEA498]">
            {photo ? <img src={photo} alt="" className="w-full h-full object-cover" /> : <PawPrint className="w-9 h-9" aria-hidden="true" />}
          </span>
          <span className="text-sm font-semibold text-emerald-700">{busy === 'foto' ? 'Memproses foto…' : photo ? 'Ganti foto' : 'Pilih foto'}</span>
          <input type="file" accept="image/*" onChange={pick} disabled={busy !== null} className="sr-only" />
        </label>
        {checked && noPhoto && <p role="alert" className="text-xs text-rose-700 text-center">Foto anabul wajib dipilih</p>}
        <Field label="Nama anabul" required value={name} onValue={setName} error={invalid ? 'Nama anabul wajib diisi' : ''} />
        {error && <p role="alert" className="text-xs text-rose-700">{error}</p>}
        <div className="flex gap-2">
          <button type="submit" disabled={busy !== null} aria-busy={busy === 'simpan'} className={`flex-1 min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
            {busy === 'simpan' ? 'Menyimpan…' : 'Simpan'}
          </button>
          <button type="button" onClick={onClose} disabled={busy !== null} className={`min-h-11 px-4 rounded-xl border border-[#E5DDD2] text-sm font-semibold text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
            Batal
          </button>
        </div>
        {pet && (linked ? (
          <p className="text-xs text-[#6B635A] text-center">Anabul ini sudah punya link QR. Untuk menghapusnya, hubungi admin.</p>
        ) : (
          <button type="button" onClick={() => { setConfirming(true); setError(''); }} disabled={busy !== null} className={`w-full min-h-11 rounded-xl text-sm font-semibold text-rose-700 hover:bg-rose-50 cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
            Hapus anabul
          </button>
        ))}
      </form>
    </Dialog>
  );
};

const FIELDS = [
  { key: 'address', label: 'Alamat lengkap', required: true },
  { key: 'province', label: 'Provinsi', required: true },
  { key: 'city', label: 'Kota / Kabupaten', required: true },
  { key: 'postcode', label: 'Kode pos', required: false },
] as const;

const AddressTile: React.FC<Pick<CustomerProfileProps, 'customer' | 'onUpdate'>> = ({ customer, onUpdate }) => {
  const reduced = useReducedMotion();
  const current = { address: customer.address ?? '', province: customer.province ?? '', city: customer.city ?? '', postcode: customer.postcode ?? '' };
  const [form, setForm] = useState<typeof current | null>(null);
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const [closed, setClosed] = useState<'batal' | 'tersimpan' | null>(null);

  const close = (how: 'batal' | 'tersimpan') => { setForm(null); setChecked(false); setError(''); setClosed(how); };

  const save = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!form || saving) return;
    setChecked(true);
    if (FIELDS.some((f) => f.required && !form[f.key].trim())) { focusFirstError(event.currentTarget); return; }
    const address = { address: form.address.trim(), province: form.province.trim(), city: form.city.trim(), postcode: form.postcode.trim() };
    setSaving(true);
    setError('');
    try {
      const { data, error: failed } = await customerAuth.from('customers').update(address).eq('id', customer.id).select('id');
      if (failed) throw new Error(saveError(failed));
      if (!data?.length) throw new Error('Data pelanggan tidak ditemukan.');
      onUpdate(address);
      close('tersimpan');
    } catch (e) {
      setError(`Alamat gagal disimpan. ${(e as Error).message}`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <motion.section variants={RISE} className={`${TILE} col-span-2`}>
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
          className="overflow-clip"
        >
          <div className="space-y-3 pt-3 px-0.5">
            {FIELDS.map(({ key, label, required }) => (
              <Field
                key={key}
                label={label}
                required={required}
                multiline={key === 'address'}
                rows={key === 'address' ? 3 : undefined}
                autoFocus={key === 'address'}
                inputMode={key === 'postcode' ? 'numeric' : undefined}
                value={form[key]}
                onValue={(value) => setForm({ ...form, [key]: value })}
                error={checked && required && !form[key].trim() ? `${label} wajib diisi` : ''}
              />
            ))}
          </div>
          <SaveBar className="mt-3 px-0.5">
            {error && <p role="alert" className="mb-2 text-sm text-rose-700">{error}</p>}
            <div className="flex gap-2">
            <button type="submit" disabled={saving} aria-busy={saving} className={`flex-1 min-h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
              {saving ? 'Menyimpan…' : 'Simpan'}
            </button>
            <button type="button" onClick={() => close('batal')} disabled={saving} className={`min-h-11 px-4 rounded-xl border border-[#E5DDD2] text-sm font-semibold text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors disabled:opacity-60 ${FOCUS}`}>
              Batal
            </button>
            </div>
          </SaveBar>
        </motion.form>
      ) : (
        <p className="text-sm text-[#6B635A] leading-relaxed mt-1 break-words">
          {[customer.address, customer.city, customer.province, customer.postcode].filter(Boolean).join(', ') || 'Belum diisi'}
        </p>
      )}
    </motion.section>
  );
};

const OrdersTile: React.FC<Pick<CustomerProfileProps, 'lastOrderId' | 'onShop' | 'starters'> & { pets: PetData[] }> = ({ lastOrderId, onShop, starters, pets }) => {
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

  if (!orders) return null;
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
      ) : orders.length === 0 ? (
        <div className="pt-2">
          <h4 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#262320] leading-tight break-words">Kejutan pertama untuk {pets[0]?.name || 'anabul Anda'}</h4>
          <p className="text-sm text-[#6B635A] leading-relaxed mt-2 max-w-xl">
            Belum ada pesanan di sini. Mulai dari satu yang ingin dicoba, lalu lihat reaksinya. Pesanan Anda akan tercatat di sini, jadi favoritnya mudah dicari lagi.
          </p>
          {starters.length > 0 && <div className="grid grid-cols-2 md:grid-cols-4 gap-2 sm:gap-4 -mx-3 sm:mx-0 mt-5">{starters}</div>}
          <button type="button" onClick={onShop} className={`mt-5 w-full sm:w-auto min-h-11 px-6 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors ${FOCUS}`}>
            Lihat semua produk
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

// Layar lebar: empat kolom. HP: dua kolom.
const petSpan = (index: number, count: number) => {
  if (count === 1) return 'col-span-full';
  if (count === 2) return 'lg:col-span-2';
  return index === 0 && count % 2 ? `col-span-2 ${count === 3 ? '' : 'lg:col-span-1'}` : '';
};

export const CustomerProfile: React.FC<CustomerProfileProps> = ({ customer, onUpdate, lastOrderId, onShop, onSignOut, onOpenReseller, starters, points, nickname }) => {
  const kinds = usePetKinds(customer.id);
  const reduced = useReducedMotion();
  const pets: PetData[] = Array.isArray(customer.pets) ? customer.pets : [];
  const [loading, setLoading] = useState<{ index: number; as: Opening } | null>(null);
  const [opened, setOpened] = useState<{ customer: Customer; index: number; page: TagKind; as: Opening } | null>(null);
  const [choosing, setChoosing] = useState<number | null>(null);
  const [petForm, setPetForm] = useState<{ pet?: PetData } | null>(null);
  const [saved, setSaved] = useState('');
  const announce = (text: string) => { setSaved(text); setTimeout(() => setSaved(''), 4000); };

  // Di profil, anabul yang belum dicentang admin dianggap tidak punya tag. null: jenis tag gagal dibaca, jadi jangan menghalangi.
  const pagesOf = (pet: PetData) => TAGS.map((tag) => tag.page).filter((page) => kinds === null || kinds?.get(pet.id ?? '')?.has(page));

  // Link yang pernah tersimpan mungkin sudah dicetak sebagai QR, walau admin belum mencentang jenis tagnya.
  const hasLink = (pet?: PetData) => Boolean(pet && (pet.permanent_link || pet.passport_link || customer.pet_links?.[pet.id!] || customer.pet_links?.[`passport_${pet.id}`]));

  // Seluruh daftar anabul ikut tersimpan, jadi popup harus mulai dari isi database terbaru.
  const open = async (index: number, page: TagKind, as: Opening) => {
    if (loading) return;
    setSaved('');
    setChoosing(null);
    setLoading({ index, as });
    const { data } = await customerAuth.from('customers').select('*').eq('id', customer.id).maybeSingle();
    setLoading(null);
    if (!data) { alert('Data anabul belum bisa dimuat. Periksa koneksi, lalu coba lagi.'); return; }
    const fresh = data as Customer;
    const list: PetData[] = Array.isArray(fresh.pets) ? fresh.pets : [];
    const wanted = pets[index];
    const at = wanted ? list.findIndex((pet, i) => (wanted.id ? pet.id === wanted.id : i === index && !pet.id)) : 0;
    onUpdate({ pets: list, pet_links: fresh.pet_links });
    if (at < 0) { alert(`${wanted.name} sudah tidak ada di data Anda.`); return; }
    setOpened({ customer: fresh, index: at, page, as });
  };

  const view = (index: number) => {
    const pages = pagesOf(pets[index]);
    if (pages.length === 1) open(index, pages[0], 'lihat');
    else setChoosing(index);
  };

  const PetPage = opened?.page === 'passport' ? AnabulPassportPage : LostAndFoundPage;
  const petPageProps = opened && {
    inPopup: true,
    customer: opened.customer,
    initialPetIndex: opened.index,
    onCustomerUpdate: (updated: Customer) => onUpdate({ pets: updated.pets, pet_links: updated.pet_links }),
  };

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

        {onOpenReseller && (
          <button type="button" onClick={onOpenReseller} className={`col-span-full min-h-12 rounded-xl border border-amber-300 bg-amber-50 text-sm font-bold text-amber-900 cursor-pointer ${FOCUS}`}>
            Buka Halaman Reseller
          </button>
        )}

        <AddressTile customer={customer} onUpdate={onUpdate} />

        {points && <Adventure mine={points} customerId={customer.id} name={nickname} />}

        {pets.map((pet, i) => (
          <PetTile key={pet.id ?? i} pet={pet} tagged={pagesOf(pet).length > 0} loading={loading?.index === i ? loading.as : undefined} className={petSpan(i, pets.length)} onEdit={() => open(i, pagesOf(pet)[0], 'edit')} onView={() => view(i)} onChange={kinds && pet.id ? () => setPetForm({ pet }) : undefined} />
        ))}
        <motion.section variants={RISE} className="col-span-full rounded-[22px] border border-dashed border-[#CFC5B7] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className={TITLE}>{pets.length === 0 ? 'Belum ada anabul' : 'Punya anabul lain?'}</h3>
            <p className="text-sm text-[#6B635A] mt-1">Cukup isi foto dan namanya.</p>
          </div>
          <button type="button" onClick={() => setPetForm({})} className={`w-full sm:w-auto min-h-11 px-5 rounded-xl bg-emerald-50 text-emerald-800 hover:bg-emerald-100 text-sm font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${FOCUS}`}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Tambah anabul
          </button>
        </motion.section>

        <OrdersTile lastOrderId={lastOrderId} onShop={onShop} starters={starters} pets={pets} />

        <button type="button" onClick={onSignOut} className={`col-span-full min-h-12 rounded-xl border border-[#E5DDD2] bg-white text-sm font-semibold text-[#4B453F] cursor-pointer ${FOCUS}`}>
          Keluar
        </button>
      </motion.div>

      <p role="status" className={saved ? 'fixed bottom-6 max-sm:bottom-24 left-4 z-40 max-w-[70vw] rounded-full bg-[#262320] px-4 py-2.5 text-xs font-semibold text-white shadow-lg' : 'sr-only'}>{saved}</p>

      {petForm && (
        <PetDialog
          customerId={customer.id}
          pet={petForm.pet}
          linked={hasLink(petForm.pet)}
          onClose={() => setPetForm(null)}
          onSaved={(list, message) => {
            setPetForm(null);
            onUpdate({ pets: list });
            announce(message);
          }}
        />
      )}

      {choosing !== null && pets[choosing] && (
        <Dialog label={`Lihat halaman ${pets[choosing].name}`} onClose={() => setChoosing(null)} className="m-auto w-[calc(100%-2rem)] max-w-sm rounded-[22px] border border-[#EAE3D8] bg-white p-5 space-y-4 backdrop:bg-[#262320]/50">
          <div>
            <h3 className={`${TITLE} break-words`}>{pets[choosing].name}</h3>
            <p className="text-sm text-[#6B635A] mt-1">Halaman mana yang ingin dilihat?</p>
          </div>
          <TagButtons pages={pagesOf(pets[choosing])} onOpen={(page) => open(choosing, page, 'lihat')} />
          <button type="button" onClick={() => setChoosing(null)} className={`w-full min-h-11 rounded-xl border border-[#E5DDD2] text-sm font-semibold text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors ${FOCUS}`}>
            Batal
          </button>
        </Dialog>
      )}

      {opened && petPageProps && opened.as === 'edit' && (
        <Dialog label="Edit profil anabul" onClose={() => setOpened(null)} className="m-0 h-full w-full max-h-none max-w-none bg-transparent">
          <PetPage
            {...petPageProps}
            onEditClose={(name) => {
              setOpened(null);
              if (!name) return;
              announce(`Data ${name} tersimpan`);
            }}
          />
        </Dialog>
      )}

      {opened && petPageProps && opened.as === 'lihat' && (
        <Dialog label={TAGS.find((tag) => tag.page === opened.page)!.label} onClose={() => setOpened(null)} className="m-auto w-[calc(100%-1.5rem)] max-w-md max-h-[92dvh] overflow-y-auto rounded-[28px] bg-[#F0F7FD] backdrop:bg-[#262320]/60">
          <div className="sticky top-0 z-30 flex items-center justify-between bg-white/95 border-b border-[#EAE3D8] pl-5 pr-2 py-1.5">
            <h3 className={TITLE}>{TAGS.find((tag) => tag.page === opened.page)!.label}</h3>
            <button type="button" aria-label="Tutup" onClick={() => setOpened(null)} className={`w-11 h-11 rounded-full text-[#4B453F] hover:bg-[#F5F1EB] cursor-pointer transition-colors ${FOCUS}`}>✕</button>
          </div>
          <PetPage {...petPageProps} />
        </Dialog>
      )}
    </main>
    </MotionConfig>
  );
};
