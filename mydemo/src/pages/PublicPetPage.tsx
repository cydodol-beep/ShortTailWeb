import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useParams } from 'react-router';
import { formatDate } from '../lib/format';
import { detectOneTimeGps, dispatchWhatsAppUrl, petWhatsAppUrl } from '../lib/gpsWhatsApp';
import { fetchPublicPet, GENDERS, PET_TYPES, petAge, petMessage, petPhotoUrl, type LinkType, type PublicBio, type PublicPet } from '../lib/pets';
import { Seo } from '../seo/Seo';
import { BrandLoader, Spinner } from '../components/BrandLoader';

// Halaman hasil pindai QR. Hanya bisa dilihat: tidak ada navigasi toko dan tidak ada tombol ubah.
// /t/:token dan /p/:token (QR lama) sama-sama menampilkan fitur yang sedang aktif untuk anabul itu.

const card = 'card-surface p-6';
// Tombol lebar: WhatsApp adalah tindakan utama, telepon cadangan.
const wideBtn = 'flex min-h-12 w-full items-center justify-center gap-2 rounded-full px-6 text-base font-bold disabled:opacity-60';
const mainBtn = `${wideBtn} bg-gradient-to-r from-green to-green-deep text-on-green shadow-sm`;

export default function PublicPetPage({ type: route }: { type: LinkType }) {
  const { token = '' } = useParams();
  const [pet, setPet] = useState<PublicPet | null | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    setPet(undefined);
    setError(null);
    fetchPublicPet(token, route).then(
      (p) => active && setPet(p),
      (e: Error) => active && setError(e.message),
    );
    return () => {
      active = false;
    };
  }, [token, route, attempt]);
  // Database lama (sebelum migrasi 1500) belum mengirim feature; saat itu jenis diambil dari alamat.
  const type: LinkType = pet?.feature ?? route;

  const title = type === 'lost_found' ? 'Smart Pet Tag' : 'Anabul Passport';
  return (
    <main className="min-h-dvh aurora px-4 pb-[max(2rem,env(safe-area-inset-bottom))] pt-[max(1.5rem,env(safe-area-inset-top))] text-ink">
      {/* Berisi nomor pemilik, jadi tidak boleh masuk mesin pencari. */}
      <Seo title={title} description="Halaman identitas anabul ShortTail.id." path="/pet" noindex />
      <div className="mx-auto flex max-w-md flex-col gap-4">
        {error ? (
          <div className={card}>
            <h1 className="text-xl font-bold">Halaman belum bisa dimuat</h1>
            <p role="alert" className="mt-2">
              {error}
            </p>
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className={`${mainBtn} mt-4`}>
              Coba lagi
            </button>
          </div>
        ) : pet === undefined ? (
          <BrandLoader label="Memuat profil anabul…" />
        ) : pet === null ? (
          <div className={card}>
            <h1 className="text-xl font-bold">Tag tidak aktif</h1>
            <p className="mt-2">Tag ini belum diaktifkan atau tautannya sudah diganti. Jika Anda menemukan anabul dengan tag ini, hubungi ShortTail.id.</p>
          </div>
        ) : (
          <>
            <Identity pet={pet} type={type} />
            {/* Passport: bio selalu di atas kartu kontak. */}
            {type === 'passport' && pet.bio && <PetBioSection bio={pet.bio} />}
            <Contact pet={pet} type={type} />
            {type === 'lost_found' && pet.bio && <PetBioSection bio={pet.bio} />}
            <p className="text-center text-xs text-ink-muted">ShortTail.id</p>
          </>
        )}
      </div>
    </main>
  );
}

function PetPhoto({ pet }: { pet: PublicPet }) {
  const [failed, setFailed] = useState(false);
  const src = petPhotoUrl(pet.photo_path);
  if (src && !failed) return <img src={src} alt={`Foto ${pet.name}`} onError={() => setFailed(true)} className="size-40 rounded-full border-4 border-white object-cover shadow" />;
  return (
    <div className="grid size-40 place-items-center rounded-full border-4 border-white bg-gold-soft text-6xl font-bold text-gold-text shadow" aria-hidden="true">
      {pet.name.charAt(0).toUpperCase()}
    </div>
  );
}

function Identity({ pet, type }: { pet: PublicPet; type: LinkType }) {
  const lost = type === 'lost_found';
  return (
    <header className={`${card} flex flex-col items-center gap-4 text-center`}>
      {lost && <p className="rounded-full bg-green-soft px-4 py-2 text-xs font-bold text-green">Smart Pet Tag</p>}
      <div className={lost && pet.note ? 'relative mt-2 flex w-64 justify-center pt-6' : 'pt-2'}>
        {lost && pet.note && (
          <svg viewBox="0 0 256 150" className="absolute inset-x-0 top-0 w-64 overflow-visible" role="img" aria-label={pet.note}>
            <path id="busur" d="M 24 132 A 104 104 0 0 1 232 132" fill="none" />
            {/* Teks panjang dirapatkan supaya tetap muat di busur. */}
            <text className="fill-gold-text font-hand font-bold" fontSize={26} textAnchor="middle" {...(pet.note.length > 26 ? { textLength: 300, lengthAdjust: 'spacingAndGlyphs' as const } : {})}>
              <textPath href="#busur" startOffset="50%">
                {pet.note}
              </textPath>
            </text>
          </svg>
        )}
        <PetPhoto pet={pet} />
      </div>
      <div>
        <h1 translate="no" className="notranslate break-words text-3xl font-extrabold">
          {pet.name}
        </h1>
        <p className="mt-2 text-ink-muted">{[PET_TYPES[pet.type], pet.breed].filter(Boolean).join(' · ')}</p>
        <p className="text-sm text-ink-muted">Tag #{pet.tag_number}</p>
      </div>
      {lost && pet.temperament && <p className="rounded-full bg-gold-soft px-4 py-2 text-sm font-semibold">{pet.temperament}</p>}
      {lost && pet.microchip && <p className="text-sm">Microchip: {pet.microchip}</p>}
      {lost && pet.phone && (
        <a href={`tel:+${pet.phone}`} className={`${wideBtn} border border-line bg-white text-green`}>
          Telepon pemilik
        </a>
      )}
    </header>
  );
}

function Contact({ pet, type }: { pet: PublicPet; type: LinkType }) {
  const [gps, setGps] = useState(pet.gps);
  const [status, setStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    // Kembali dari WhatsApp lewat tombol back bisa menampilkan halaman beku dengan status lama.
    const reset = () => {
      setBusy(false);
      setStatus(null);
    };
    window.addEventListener('pageshow', reset);
    return () => {
      alive.current = false;
      window.removeEventListener('pageshow', reset);
    };
  }, []);

  if (!pet.phone) {
    return (
      <section className={card}>
        <h2 className="text-lg font-bold">Contact my Owner</h2>
        <p className="mt-2">Pemilik belum mengisi nomor WhatsApp. Hubungi ShortTail.id dan sebutkan Tag #{pet.tag_number}.</p>
      </section>
    );
  }
  const phone = pet.phone;
  const text = petMessage(pet, type);

  function onClick() {
    if (!gps) return dispatchWhatsAppUrl(petWhatsAppUrl(phone, text));
    // Permintaan lokasi harus menjadi hal pertama di dalam klik (lihat gpsWhatsApp.ts).
    const position = detectOneTimeGps();
    setBusy(true);
    setStatus('Mengambil lokasi Anda. Izinkan akses lokasi jika diminta.');
    void position.then((map) => {
      if (!alive.current) return;
      setBusy(false);
      setStatus(map ? 'Membuka WhatsApp dengan lokasi Anda.' : 'Lokasi tidak tersedia. Membuka WhatsApp tanpa lokasi.');
      dispatchWhatsAppUrl(petWhatsAppUrl(phone, map ? `${text}\n\nLokasi saya: ${map}` : text));
    });
  }

  return (
    <section className={`${card} flex flex-col gap-4`}>
      <h2 className="text-lg font-bold">Contact my Owner</h2>
      <p className="text-sm">
        Pesan Anda akan langsung terbuka di Whatsapp nomor Pemilik <span className="font-semibold">{phone}</span>
      </p>
      <label className="flex min-h-12 cursor-pointer items-center justify-between gap-4 rounded-2xl bg-gold-soft px-4 py-2 text-sm">
        <span>
          <span className="block font-semibold">Kirim lokasi saya satu kali</span>
          <span className="text-ink-muted">Hanya masuk ke pesan WhatsApp Anda, tidak disimpan.</span>
        </span>
        <input type="checkbox" role="switch" checked={gps} disabled={busy} onChange={(e) => setGps(e.target.checked)} className="size-6 shrink-0 accent-green" />
      </label>
      <button type="button" disabled={busy} onClick={onClick} className={mainBtn}>
        {busy && <Spinner />}
        {busy ? 'Mengambil lokasi…' : (type === 'lost_found' && pet.button_label?.trim()) || 'Hubungi lewat WhatsApp'}
      </button>
      <p role="status" className="text-sm empty:hidden">
        {status ?? ''}
      </p>
      {busy && (
        <a href={petWhatsAppUrl(phone, text)} className="min-h-12 text-center text-sm font-semibold text-green underline">
          Buka WhatsApp tanpa lokasi
        </a>
      )}
    </section>
  );
}

/** Biodata lengkap. Baris yang kosong tidak ditampilkan. */
function PetBioSection({ bio }: { bio: PublicBio }) {
  const age = bio.birth_date ? petAge(bio.birth_date) : null;
  const facts: Array<[string, string | null]> = [
    ['Tanggal lahir', bio.birth_date && `${formatDate(bio.birth_date)}${age ? ` (${age})` : ''}`],
    ['Jenis kelamin', bio.gender && GENDERS[bio.gender]],
    ['Warna dan ciri', bio.color_markings],
    ['Steril', bio.sterilized === null ? null : bio.sterilized ? 'Sudah' : 'Belum'],
    ['Makanan favorit', bio.favorite_food],
    ['Sifat dan kebiasaan', bio.character_notes],
    ['Kesukaan', bio.preferences],
  ];
  const shown = facts.filter(([, v]) => v);
  const join = (...parts: Array<string | null | false | undefined>) => parts.filter(Boolean).join(' · ');
  const lists: Array<[string, Array<{ title: string; detail: string; phone?: string | null }>]> = [
    ['Riwayat vaksin', bio.vaccinations.map((v) => ({ title: v.name, detail: join(v.on && formatDate(v.on), v.next && `berikutnya ${formatDate(v.next)}`) }))],
    ['Alergi', bio.allergies.map((a) => ({ title: a.allergen, detail: join(a.severity, a.reaction) }))],
    ['Catatan medis', bio.medical.map((m) => ({ title: m.description, detail: join(m.type, m.on && formatDate(m.on)) }))],
    ['Dokter hewan', bio.vets.map((v) => ({ title: join(v.clinic, v.vet), detail: v.address ?? '', phone: v.phone }))],
  ];
  const filled = lists.filter(([, items]) => items.length > 0);
  if (shown.length + filled.length === 0) return <p className={`${card} text-ink-muted`}>Pemilik belum mengisi biodata.</p>;
  return (
    <section className={`${card} flex flex-col gap-6`}>
      <h2 className="text-lg font-bold">Biodata</h2>
      {shown.length > 0 && (
        <dl className="flex flex-col gap-4 text-sm">
          {shown.map(([k, v]) => (
            <div key={k}>
              <dt className="text-ink-muted">{k}</dt>
              <dd className="whitespace-pre-line break-words text-base font-medium">{v}</dd>
            </div>
          ))}
        </dl>
      )}
      {filled.map(([title, items]) => (
        <BioList key={title} title={title}>
          {items.map((i, n) => (
            <li key={n} className="rounded-2xl bg-green-soft p-4 text-sm">
              <p className="whitespace-pre-line break-words font-semibold">{i.title}</p>
              {i.detail && <p className="break-words text-ink">{i.detail}</p>}
              {i.phone && (
                <a href={`tel:${i.phone.replace(/[^\d+]/g, '')}`} className="inline-flex min-h-12 items-center font-semibold text-green underline">
                  {i.phone}
                </a>
              )}
            </li>
          ))}
        </BioList>
      ))}
    </section>
  );
}

function BioList({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-2 font-bold">{title}</h3>
      <ul className="flex flex-col gap-2">{children}</ul>
    </div>
  );
}
