import { primaryBtn } from './parts';

// Pembuka halaman depan. Teks disetujui pemilik (spec 2026-12-22-poles-admin-depan-design.md).
// Ikut di-prerender, jadi tidak boleh membaca window saat render.
export function StoreHero({ onShop }: { onShop: () => void }) {
  return (
    <section aria-labelledby="hero-title" className="grid items-center gap-6 py-6 md:grid-cols-[1fr_auto]">
      <div className="flex max-w-xl flex-col items-start gap-4">
        <h1 id="hero-title" className="text-balance text-3xl font-extrabold leading-tight text-ink sm:text-4xl md:text-5xl">
          Nametag ber-QR untuk anabul Anda
        </h1>
        <p className="text-pretty text-lg text-ink-muted">
          Saat anabul hilang, penemunya cukup memindai tag untuk menghubungi Anda. Data vaksin juga bisa disimpan di Paspor Anabul.
        </p>
        {/* Tautan biasa: tetap jalan sebelum JavaScript dimuat; dengan JavaScript, gulirannya menghormati reduced-motion. */}
        <a
          href="#produk"
          onClick={(e) => {
            e.preventDefault();
            onShop();
          }}
          className={`${primaryBtn} px-6 text-base`}
        >
          Lihat produk
        </a>
      </div>
      <TagArt />
    </section>
  );
}

/** Ilustrasi tag bulat ber-QR. Hiasan saja; pola QR-nya bukan kode yang bisa dipindai. */
function TagArt() {
  // Kotak 7x7 bergaya QR, dibuat tetap supaya HTML prerender dan browser sama.
  const cells = ['1111101', '1000101', '1011101', '0001000', '1101011', '0100101', '1101110'];
  return (
    <svg viewBox="0 0 200 230" aria-hidden="true" className="mx-auto w-24 md:w-56">
      <circle cx="100" cy="32" r="14" fill="none" className="stroke-gold" strokeWidth="6" />
      <circle cx="100" cy="130" r="92" className="fill-green-deep" />
      <circle cx="100" cy="130" r="80" fill="none" className="stroke-gold" strokeWidth="3" />
      <rect x="58" y="88" width="84" height="84" rx="10" className="fill-cream" />
      {cells.flatMap((row, y) =>
        [...row].map((c, x) => (c === '1' ? <rect key={`${x}-${y}`} x={66 + x * 10} y={96 + y * 10} width="9" height="9" rx="1.5" className="fill-green-deep" /> : null)),
      )}
    </svg>
  );
}
