import { Link } from 'react-router';
import { Seo } from '../seo/Seo';

const FEATURES = [
  {
    name: 'Lost & Found',
    text: 'Orang yang menemukan anabul Anda cukup memindai QR di tag, lalu menghubungi Anda lewat telepon atau WhatsApp. Penemu bisa ikut mengirim lokasinya.',
  },
  {
    name: 'Anabul Passport',
    text: 'Biodata anabul dalam satu halaman: identitas, vaksin, alergi, catatan medis, dan dokter hewan. Mudah ditunjukkan ke klinik, pet hotel, atau pengasuh.',
  },
];

// Halaman publik yang menjelaskan layanan tag. Di-prerender untuk mesin pencari.
export function PetPortal() {
  return (
    <main className="min-h-dvh aurora px-4 py-6 text-ink">
      <Seo
        title="Tag QR Anabul: Lost & Found dan Passport"
        description="Tag QR ShortTail.id membantu anabul yang hilang cepat pulang dan menyimpan biodata, vaksin, serta alergi di satu halaman."
        path="/pet"
      />
      <div className="mx-auto flex max-w-lg flex-col gap-4">
        <h1 className="text-3xl font-extrabold">Tag QR untuk anabul Anda</h1>
        <p>Setiap anabul punya halaman sendiri dengan tautan permanen. Data bisa diperbarui kapan saja tanpa mengganti tag.</p>
        {FEATURES.map((f) => (
          <section key={f.name} className="rounded-2xl border border-line bg-white p-6 shadow-sm">
            <h2 className="text-xl font-bold text-green">{f.name}</h2>
            <p className="mt-2">{f.text}</p>
          </section>
        ))}
        <section className="rounded-2xl bg-gold-soft p-6">
          <h2 className="text-xl font-bold">Cara mulai</h2>
          <ol className="mt-2 list-decimal pl-6">
            <li>Buat akun dan isi profil anabul.</li>
            <li>Admin ShortTail.id mengaktifkan fitur untuk anabul Anda.</li>
            <li>Tag QR siap dipasang di kalung.</li>
          </ol>
          <Link to="/anabul" className="mt-4 inline-flex min-h-12 items-center rounded-full bg-green px-6 font-bold text-white">
            Isi profil anabul
          </Link>
        </section>
        <Link to="/" className="inline-flex min-h-12 items-center font-semibold text-green underline">
          Kembali ke toko
        </Link>
      </div>
    </main>
  );
}
