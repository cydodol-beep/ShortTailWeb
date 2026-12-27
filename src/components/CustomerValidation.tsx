import React, { useState, useEffect } from 'react';
import { customerAuth, findCustomers, GOOGLE_LOGIN_ERROR, saveError, signInWithGoogle } from '../lib/customerAuth';
import { getStoreSettingsCached } from '../lib/storeCache';
import { normalizePhoneNumber, formatDisplayPhone, maskPhoneNumber, maskName, maskAddress } from '../lib/utils';
import { Customer } from '../types';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';
import { Search, UserPlus, CheckCircle2, Phone, MapPin, Building, ArrowRight, Store, ShieldCheck } from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';

// Sama dengan customer_phone_key di database, supaya nomor yang disimpan selalu bisa ditemukan lagi.
const cleanPhone = (phone: string) => normalizePhoneNumber(phone).replace(/^(62)?0*/, '62');

// Google menolak login dari browser bawaan aplikasi.
const inAppBrowser = /Instagram|FBAN|FBAV|TikTok|BytedanceWebview|\bLine\/|; wv\)/i.test(navigator.userAgent);

export const WA_HELP_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, saya butuh bantuan untuk masuk ke toko.')}`;

interface CustomerValidationProps {
  /** Throw = akun gagal ditautkan. */
  onCustomerValidated: (customer: Customer) => Promise<void>;
  /** Null = belum login Google. Terisi = sudah login, tetapi belum tertaut ke data pelanggan. */
  accountEmail: string | null;
  /** Alasan diminta masuk. */
  notice?: string;
  /** Tanpa ini tidak ada jalan kembali ke toko. */
  onBack?: () => void;
  /** Pelanggan yang masih diingat perangkat ini. */
  remembered?: Customer | null;
  onForget?: () => void;
  onSignOut?: () => void;
  onOpenPromptModal?: () => void;
  onOpenThankYouNote?: () => void;
  onOpenLostAndFound?: () => void;
  storeLogo?: string | null;
  storeName?: string;
}

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" className="w-5 h-5" aria-hidden="true">
    <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z" />
    <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z" />
    <path fill="#FBBC05" d="M10.53 28.59A14.5 14.5 0 0 1 9.77 24c0-1.6.27-3.14.76-4.59l-7.98-6.19A23.9 23.9 0 0 0 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z" />
    <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z" />
  </svg>
);

export const CustomerValidation: React.FC<CustomerValidationProps> = ({
  onCustomerValidated,
  accountEmail,
  notice,
  onBack,
  remembered,
  onForget,
  onSignOut,
  onOpenPromptModal,
  onOpenThankYouNote,
  onOpenLostAndFound,
  storeLogo: propStoreLogo,
  storeName: propStoreName,
}) => {
  const [storeLogo, setStoreLogo] = useState<string | null>(propStoreLogo || null);
  const [storeName, setStoreName] = useState<string>(propStoreName || 'ShortTail Web Store');

  useEffect(() => {
    if (propStoreLogo) setStoreLogo(propStoreLogo);
    if (propStoreName) setStoreName(propStoreName);
  }, [propStoreLogo, propStoreName]);

  useEffect(() => {
    if (!storeLogo) {
      getStoreSettingsCached().then((data) => {
        if (data.store_logo) setStoreLogo(data.store_logo);
        if (data.store_name) setStoreName(data.store_name);
      });
    }
  }, [storeLogo]);

  const [phoneInput, setPhoneInput] = useState('628');
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [results, setResults] = useState<Customer[]>([]);
  const [confirming, setConfirming] = useState(false);

  // New customer form state
  const [formData, setFormData] = useState({
    name: '',
    phone: '628',
    address: '',
    province: 'DKI Jakarta',
    city: 'Jakarta Selatan',
    postcode: '',
  });
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Tanpa id, data lama tidak bisa ditautkan langsung dan harus dicari lewat nomor HP.
  const askRemembered = Boolean(accountEmail && remembered?.id);

  const handleGoogle = async () => {
    setErrorMsg('');
    if (!(await signInWithGoogle())) setErrorMsg(GOOGLE_LOGIN_ERROR);
  };

  const confirmCustomer = async (customer: Customer) => {
    setConfirming(true);
    setErrorMsg('');
    try {
      await onCustomerValidated(customer);
    } catch (err: any) {
      console.error('Error linking customer:', err);
      if (askRemembered && err?.code === 'P0001') {
        // Salinan di perangkat sudah usang: datanya dihapus atau nomornya diubah staf.
        onForget?.();
        setErrorMsg('Data lama tidak ditemukan. Isi nomor HP Anda.');
      } else if (err?.code === 'ST001') {
        setErrorMsg('Nomor ini sudah terhubung ke akun Google lain. Hubungi admin lewat WhatsApp.');
      } else {
        setErrorMsg('Gagal menautkan akun. Coba lagi.');
      }
    } finally {
      setConfirming(false);
    }
  };

  const handlePhoneInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let val = e.target.value;
    // ensure it starts or formats nicely
    setPhoneInput(val);
    setSearched(false);
    setResults([]);
    setErrorMsg('');
  };

  const handleSearchPhone = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const formatted = cleanPhone(phoneInput);
    if (formatted.length < 10) {
      setErrorMsg('Masukkan nomor telepon yang valid (minimal 8 digit)');
      return;
    }

    setLoading(true);
    setErrorMsg('');
    setSearched(false);
    setResults([]);

    try {
      const found = await findCustomers(formatted);
      found.forEach((cust) => {
        if (cust.pets?.length) return;
        try {
          const localPet = localStorage.getItem(`shorttail_pet_${cust.phone}`);
          if (localPet) cust.pets = [JSON.parse(localPet)];
        } catch {
          // ignore
        }
      });
      setResults(found);
      setFormData((prev) => ({ ...prev, phone: formatted }));
      setSearched(true);
    } catch (err: any) {
      console.error(err);
      setErrorMsg('Gagal terhubung ke database. Periksa koneksi internet.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterNewCustomer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.name.trim()) {
      setErrorMsg('Nama lengkap wajib diisi.');
      return;
    }
    if (!formData.address.trim()) {
      setErrorMsg('Alamat lengkap wajib diisi.');
      return;
    }

    const formattedPhone = cleanPhone(formData.phone);
    if (formattedPhone.length < 10) {
      setErrorMsg('Nomor HP tidak valid.');
      return;
    }

    setSaving(true);
    setErrorMsg('');

    try {
      // Nomor di formulir bisa diubah, jadi dicek ulang supaya tidak menjadi data ganda.
      const existing = await findCustomers(formattedPhone);
      if (existing.length > 0) {
        setResults(existing);
        return;
      }

      // ID dibuat di sini: sebelum tertaut, data yang baru disimpan belum boleh dibaca kembali.
      const newCust: Customer = {
        id: crypto.randomUUID(),
        name: formData.name.trim(),
        phone: formattedPhone,
        address: formData.address.trim(),
        province: formData.province.trim(),
        city: formData.city.trim(),
        postcode: formData.postcode.trim() || null,
      };

      const { error } = await customerAuth.from('customers').insert([newCust]);

      if (error) {
        console.error('Error creating customer:', error);
        setErrorMsg('Gagal menyimpan data pelanggan baru: ' + saveError(error));
      } else {
        // Diisi dulu: bila penautan gagal, tombol ulang tidak menyimpan data kedua.
        setResults([newCust]);
        await confirmCustomer(newCust);
      }
    } catch (err: any) {
      console.error(err);
      setErrorMsg('Terjadi kesalahan saat pendaftaran pelanggan.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col justify-between p-4 md:p-8 font-sans">
      {/* Main Container */}
      <div className="max-w-md w-full mx-auto my-auto py-8">
        <motion.div
          initial={{ opacity: 0, y: 15 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.3 }}
          className="bg-white rounded-3xl shadow-xl border border-slate-200/80 overflow-hidden"
        >
          {/* Card Banner */}
          <div className="bg-emerald-50 border-b border-emerald-100 p-6 text-slate-900">
            <div className="flex items-center space-x-3 mb-2">
              <div className="w-10 h-10 rounded-xl bg-white border border-slate-200/80 shadow-md flex items-center justify-center overflow-hidden shrink-0">
                {storeLogo ? (
                  <img
                    src={storeLogo}
                    alt={storeName}
                    className="w-full h-full object-cover"
                  />
                ) : (
                  <div className="w-full h-full bg-emerald-600 text-white flex items-center justify-center font-bold">
                    <Store className="w-5 h-5" />
                  </div>
                )}
              </div>
              <h2 className="text-xl font-bold tracking-tight text-emerald-950">{storeName}</h2>
            </div>
            <p className="text-xs text-emerald-700 font-medium uppercase tracking-wider">
              Customer Gateway &bull; Cek Data Pelanggan
            </p>
          </div>

          <div className="p-6">
            {notice && <p className="mb-4 text-sm text-slate-700">{notice}</p>}
            {accountEmail ? (
              <div className="mb-4 flex items-start justify-between gap-3 text-xs text-slate-600">
                <div className="min-w-0">
                  <p className="truncate">
                    Masuk sebagai <strong className="text-slate-900">{accountEmail}</strong>
                  </p>
                  {!askRemembered && <p className="mt-1">Pernah belanja? Isi nomor HP untuk menemukan data lama.</p>}
                </div>
                <button
                  type="button"
                  onClick={onSignOut}
                  className="shrink-0 font-semibold text-emerald-700 underline cursor-pointer"
                >
                  Keluar
                </button>
              </div>
            ) : (
              <div>
                {inAppBrowser && (
                  <p className="mb-4 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                    Anda membuka toko dari dalam aplikasi lain. Google mungkin menolak login di sini. Buka halaman ini di
                    Chrome atau Safari lewat menu aplikasi (⋮ atau ⋯).
                  </p>
                )}
                <button
                  type="button"
                  onClick={handleGoogle}
                  className="w-full py-3 bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 rounded-xl font-semibold text-sm flex items-center justify-center gap-2.5 cursor-pointer transition-colors"
                >
                  <GoogleIcon />
                  <span>Masuk dengan Google</span>
                </button>
                <p className="text-[11px] text-slate-500 mt-2 text-center">
                  Pelanggan lama cukup memasukkan nomor HP sekali setelah login.
                </p>
              </div>
            )}

            {askRemembered && remembered && (
              <div className="space-y-3">
                <p className="text-sm font-semibold text-slate-800">
                  Tautkan ke data {maskName(remembered.name)} ({maskPhoneNumber(remembered.phone)})?
                </p>
                <button
                  type="button"
                  onClick={() => confirmCustomer(remembered)}
                  disabled={confirming}
                  className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-sm cursor-pointer disabled:opacity-50"
                >
                  Ya, ini saya
                </button>
                <button
                  type="button"
                  onClick={onForget}
                  disabled={confirming}
                  className="w-full py-3 border border-slate-300 text-slate-700 font-semibold rounded-xl text-sm cursor-pointer disabled:opacity-50"
                >
                  Bukan saya
                </button>
              </div>
            )}

            {/* Phone Search Form */}
            {accountEmail && !askRemembered && <form onSubmit={handleSearchPhone} className="space-y-4">
              <div>
                <label htmlFor="customer-phone" className="block text-[10px] font-bold text-slate-400 uppercase mb-2 tracking-widest">
                  Nomor HP
                </label>
                <div className="relative">
                  <div className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none font-semibold text-slate-400 text-sm">
                    +62
                  </div>
                  <input
                    id="customer-phone"
                    type="tel"
                    value={phoneInput}
                    onChange={handlePhoneInputChange}
                    placeholder="812 3456 7890 (atau 0812...)"
                    className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-xl font-medium text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500 focus:bg-white transition-all text-sm"
                  />
                </div>
                <p className="text-[11px] text-slate-500 mt-1.5">
                  Format otomatis diawali <span className="font-semibold text-emerald-700">62</span>
                </p>
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full mt-3 bg-slate-900 text-white py-3 rounded-xl font-semibold text-sm hover:bg-slate-800 transition-colors shadow-lg shadow-slate-200 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                >
                  {loading ? (
                    <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                  ) : (
                    <>
                      <Search className="w-4 h-4" />
                      <span>Cek nomor</span>
                    </>
                  )}
                </button>
              </div>
            </form>}

            {errorMsg && (
              <div role="alert" className="mt-4 p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-medium">
                {errorMsg}
              </div>
            )}

            {/* Results Section */}
            <AnimatePresence mode="wait">
              {accountEmail && searched && !askRemembered && (
                <motion.div
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 'auto' }}
                  exit={{ opacity: 0, height: 0 }}
                  className="mt-6 pt-6 border-t border-slate-100"
                >
                  {results.length > 0 ? (
                    /* Existing Customer Found */
                    <div className="space-y-3">
                      {results.length > 1 && (
                        <p className="text-sm font-semibold text-slate-800">
                          Kami menemukan beberapa data. Pilih yang benar.
                        </p>
                      )}
                      {results.map((foundCustomer) => (
                        <div key={foundCustomer.id} className="bg-emerald-50/80 border border-emerald-200 rounded-xl p-4 text-emerald-950 space-y-3">
                          <div className="flex items-center space-x-2 text-emerald-700 font-bold text-sm">
                            <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                            <span>Data Pelanggan Ditemukan!</span>
                          </div>

                          <div className="space-y-2 text-xs text-slate-700 bg-white p-3.5 rounded-lg border border-emerald-100 shadow-sm">
                            <div className="flex items-center justify-between gap-2 pb-1.5 border-b border-slate-100">
                              <div className="font-bold text-slate-900 text-sm tracking-tight">{maskName(foundCustomer.name)}</div>
                              <span className="text-[10px] font-semibold bg-emerald-50 text-emerald-800 px-2 py-0.5 rounded-md border border-emerald-200/80 flex items-center gap-1 shrink-0">
                                <ShieldCheck className="w-3 h-3 text-emerald-600" />
                                <span>Protected</span>
                              </span>
                            </div>
                            <div className="flex items-center text-slate-600">
                              <Phone className="w-3.5 h-3.5 mr-1.5 text-emerald-600 shrink-0" />
                              <span className="font-mono">{maskPhoneNumber(foundCustomer.phone)}</span>
                            </div>
                            <div className="flex items-start text-slate-600">
                              <MapPin className="w-3.5 h-3.5 mr-1.5 text-emerald-600 shrink-0 mt-0.5" />
                              <span>{maskAddress(foundCustomer.address)}, {foundCustomer.city}, {foundCustomer.province} {foundCustomer.postcode || ''}</span>
                            </div>
                            {foundCustomer.pets && foundCustomer.pets.length > 0 && (
                              <div className="flex items-center justify-between pt-2 border-t border-slate-100 text-xs">
                                <div className="flex items-center gap-2">
                                  <div className="flex -space-x-1.5 overflow-hidden">
                                    {foundCustomer.pets.slice(0, 3).map((p: any, idx: number) => (
                                      <div key={idx} className="w-6 h-6 rounded-full overflow-hidden border border-white shadow-2xs bg-slate-100">
                                        <img
                                          src={p.photoUrl || '/assets/aistudio/Screenshot_2026-11-08_193920_85dd8fe9.png'}
                                          alt={p.name}
                                          className="w-full h-full object-cover"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                  <div className="text-[11px] text-slate-700">
                                    <span className="font-semibold text-emerald-800">🐾 Anabul ({foundCustomer.pets.length}):</span>{' '}
                                    <strong>{foundCustomer.pets.map((p: any) => p.name).join(', ')}</strong>
                                  </div>
                                </div>
                              </div>
                            )}
                          </div>

                          <div className="flex flex-col sm:flex-row gap-2">
                            <button
                              onClick={() => confirmCustomer(foundCustomer)}
                              disabled={confirming}
                              className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs sm:text-sm transition-all shadow-md shadow-emerald-200 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                            >
                              <span>Ini data saya</span>
                              <ArrowRight className="w-4 h-4" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    /* New Customer Registration Form */
                    <div className="space-y-4">
                      <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-amber-900 text-xs font-medium flex items-center space-x-2">
                        <UserPlus className="w-4 h-4 text-amber-600 shrink-0" />
                        <span>Nomor HP belum terdaftar. Silakan lengkapi pendaftaran di bawah ini:</span>
                      </div>

                      <form onSubmit={handleRegisterNewCustomer} className="space-y-3">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Nama Lengkap <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.name}
                            onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                            placeholder="Contoh: Budi Santoso"
                            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:bg-white outline-none"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Nomor HP (Format 62...) <span className="text-rose-500">*</span>
                          </label>
                          <input
                            type="text"
                            required
                            value={formData.phone}
                            onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                            placeholder="628123456789"
                            className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:bg-white outline-none font-mono"
                          />
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Alamat Lengkap <span className="text-rose-500">*</span>
                          </label>
                          <textarea
                            required
                            rows={2}
                            value={formData.address}
                            onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                            placeholder="Jalan, No. Rumah, RT/RW, Kelurahan, Kecamatan"
                            className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-medium focus:ring-2 focus:ring-emerald-500 focus:bg-white outline-none"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Provinsi</label>
                            <input
                              type="text"
                              value={formData.province}
                              onChange={(e) => setFormData({ ...formData, province: e.target.value })}
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                          <div>
                            <label className="block text-xs font-semibold text-slate-700 mb-1">Kota / Kabupaten</label>
                            <input
                              type="text"
                              value={formData.city}
                              onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                              className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">Kode Pos</label>
                          <input
                            type="text"
                            value={formData.postcode}
                            onChange={(e) => setFormData({ ...formData, postcode: e.target.value })}
                            placeholder="Contoh: 12340"
                            className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>

                        <button
                          type="submit"
                          disabled={saving}
                          className="w-full mt-2 py-3 bg-emerald-600 hover:bg-emerald-700 text-white font-semibold rounded-xl text-xs transition-all shadow-md shadow-emerald-200 flex items-center justify-center space-x-2 cursor-pointer disabled:opacity-50"
                        >
                          {saving ? (
                            <div className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
                          ) : (
                            <>
                              <span>Daftar & Mulai Belanja</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </form>
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
            {onBack && (
              <button
                type="button"
                onClick={onBack}
                className="w-full min-h-11 mt-4 text-sm font-semibold text-emerald-700 underline cursor-pointer"
              >
                Kembali belanja
              </button>
            )}
          </div>
        </motion.div>
      </div>

      {/* Footer */}
      <p className="text-center text-xs text-slate-600 mb-2">
        Kendala login atau mau langsung pesan?{' '}
        <a href={WA_HELP_URL} target="_blank" rel="noopener noreferrer" className="font-semibold text-emerald-700 underline">
          Chat WhatsApp
        </a>
      </p>
      <p className="text-center text-xs text-slate-500">
        Dengan masuk, Anda menyetujui{' '}
        <a href="/kebijakan-privasi.html" className="underline">Kebijakan Privasi</a>
      </p>
      <div className="text-center text-xs text-slate-400 py-4 flex flex-wrap items-center justify-center gap-x-4 gap-y-1">
        <span>&copy; {new Date().getFullYear()} {storeName} POS Integration &bull; Version 2</span>
      </div>
    </div>
  );
};
