import { useState } from 'react';
import { getBrandLogo } from '../lib/brand';

/**
 * Branded loader untuk data yang sedang dimuat: logo toko (atau monogram "ST") di dalam cincin hijau-emas.
 * Jika pengguna memilih kurangi animasi, cincin hanya berdenyut (index.css).
 */
export function BrandLoader({ label, className = '' }: { label: string; className?: string }) {
  const [logo, setLogo] = useState(getBrandLogo);
  return (
    <div role="status" aria-live="polite" className={`flex flex-col items-center justify-center gap-2 py-6 text-sm text-ink-muted ${className}`}>
      <span aria-hidden="true" className="loader-ring grid size-12 place-items-center rounded-full">
        <span className="loader-face grid size-10 place-items-center overflow-hidden rounded-full bg-cream text-xs font-bold text-green">
          {logo ? <img src={logo} alt="" onError={() => setLogo(null)} className="size-full object-contain" /> : 'ST'}
        </span>
      </span>
      <span>{label}</span>
    </div>
  );
}

/** Putaran kecil di dalam tombol yang sedang memproses. */
export function Spinner({ className = '' }: { className?: string }) {
  return <span aria-hidden="true" className={`loader-spin inline-block size-4 shrink-0 rounded-full border-2 border-current border-r-transparent ${className}`} />;
}

/** Isi tombol: label biasa, atau putaran + label proses saat busy. Pasangkan dengan disabled={busy}. */
export function BusyText({ busy, idle, working }: { busy: boolean; idle: string; working: string }) {
  return busy ? (
    <>
      <Spinner />
      <span>{working}</span>
    </>
  ) : (
    <>{idle}</>
  );
}
