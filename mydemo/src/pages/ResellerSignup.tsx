import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { btnPrimary, card, ErrorLine, input, Labeled } from '../components/ui';
import { normalizePhoneID } from '../lib/format';
import { ADMIN_WHATSAPP } from '../lib/store';
import { supabase } from '../lib/supabase';
import { Seo } from '../seo/Seo';
import { Spinner } from '../components/BrandLoader';

// Pendaftaran reseller publik, dibuka dari menu "Jadi Reseller" di toko.

const TYPES = { shorttail_brand: 'Produk bermerek ShortTail', white_label: 'Produk tanpa merek untuk merek saya sendiri' } as const;
const empty = { name: '', phone: '', email: '', business: '', city: '', address: '', notes: '' };

export function ResellerSignup() {
  const [form, setForm] = useState(empty);
  const [type, setType] = useState<keyof typeof TYPES>('shorttail_brand');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);
  const field = (key: keyof typeof empty) => ({ value: form[key], onChange: (e: { target: { value: string } }) => setForm({ ...form, [key]: e.target.value }), className: input });

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!normalizePhoneID(form.phone)) return setError('Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890.');
    if (!supabase) return setError('Pendaftaran belum tersedia. Hubungi admin lewat WhatsApp.');
    setBusy(true);
    setError(null);
    const { error: e } = await supabase.rpc('submit_reseller_registration', {
      p_name: form.name,
      p_phone: form.phone,
      p_email: form.email,
      p_reseller_type: type,
      p_business_name: form.business,
      p_city: form.city,
      p_address: form.address,
      p_notes: form.notes,
    });
    setBusy(false);
    if (e) setError(`Pendaftaran gagal dikirim: ${e.message}`);
    else setSent(true);
  }

  const message = [
    'saya tertarik menjadi reseller shorttail.id',
    `Nama: ${form.name}`,
    `WhatsApp: ${form.phone}`,
    `Email: ${form.email}`,
    `Jenis: ${TYPES[type]}`,
    form.business && `Usaha: ${form.business}`,
    form.city && `Kota: ${form.city}`,
    form.address && `Alamat: ${form.address}`,
    form.notes && `Catatan: ${form.notes}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <main className="aurora min-h-dvh px-4 py-6 text-ink md:px-6">
      <div className="mx-auto flex max-w-xl flex-col gap-6">
      <Seo title="Daftar Reseller" description="Daftar menjadi reseller ShortTail.id: jual nametag dan paspor anabul bermerek ShortTail atau dengan merek Anda sendiri." path="/reseller" />
      <Link to="/" className="flex min-h-12 items-center self-start underline">
        ShortTail.id
      </Link>
      <h1 className="text-3xl font-bold">Daftar reseller</h1>
      {sent ? (
        <div role="status" className={`${card} flex flex-col gap-4`}>
          <p>Terima kasih, pendaftaran Anda sudah kami terima. Kirim juga lewat WhatsApp supaya admin bisa langsung membalas.</p>
          <a href={`https://wa.me/${ADMIN_WHATSAPP}?text=${encodeURIComponent(message)}`} target="_blank" rel="noreferrer" className={`${btnPrimary} self-start`}>
            Kirim ke WhatsApp admin
          </a>
        </div>
      ) : (
        <form onSubmit={onSubmit} className={`${card} flex flex-col gap-4`}>
          <p>Isi data berikut. Admin akan menghubungi Anda lewat WhatsApp.</p>
          <fieldset className="flex flex-col gap-2 text-sm">
            <legend className="mb-2 font-medium">Produk yang ingin dijual</legend>
            {(Object.keys(TYPES) as Array<keyof typeof TYPES>).map((k) => (
              <label key={k} className="flex min-h-12 items-center gap-2">
                <input type="radio" name="jenis" checked={type === k} onChange={() => setType(k)} className="size-5" />
                {TYPES[k]}
              </label>
            ))}
          </fieldset>
          <Labeled label="Nama lengkap">
            <input required minLength={2} maxLength={120} autoComplete="name" {...field('name')} />
          </Labeled>
          <Labeled label="Nomor WhatsApp">
            <input required type="tel" maxLength={25} autoComplete="tel" {...field('phone')} />
          </Labeled>
          <Labeled label="Email">
            <input required type="email" maxLength={200} autoComplete="email" {...field('email')} />
          </Labeled>
          <Labeled label="Nama usaha (opsional)">
            <input maxLength={150} autoComplete="organization" {...field('business')} />
          </Labeled>
          <Labeled label="Kota (opsional)">
            <input maxLength={100} autoComplete="address-level2" {...field('city')} />
          </Labeled>
          <Labeled label="Alamat (opsional)">
            <input maxLength={500} autoComplete="street-address" {...field('address')} />
          </Labeled>
          <Labeled label="Catatan (opsional)">
            <textarea rows={3} maxLength={1000} {...field('notes')} className={`${input} py-2`} />
          </Labeled>
          <p className="text-sm">Data ini hanya dipakai untuk memproses pendaftaran reseller.</p>
          <ErrorLine message={error} />
          <button type="submit" disabled={busy} className={btnPrimary}>
            {busy && <Spinner />}
            {busy ? 'Mengirim…' : 'Kirim pendaftaran'}
          </button>
        </form>
      )}
      </div>
    </main>
  );
}
