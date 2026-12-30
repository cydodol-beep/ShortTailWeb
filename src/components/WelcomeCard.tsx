import React, { useEffect, useRef, useState } from 'react';
import { PawPrint, X } from 'lucide-react';
import { useBackClose } from '../lib/backClose';

const SEEN = 'shorttail_welcome_shown';

/** Sekali per kunjungan, dan tidak saat datang untuk melihat produk atau masuk. */
export const welcomeDue = () => {
  if (/[?&](product|product_id|item|login)=/.test(window.location.search)) return false;
  try {
    return !sessionStorage.getItem(SEEN);
  } catch {
    return true; // penyimpanan diblokir
  }
};

/** Mengajak pemilik tag QR masuk dan memperbarui data anabulnya. Tertutup sendiri saat garis waktunya habis. */
export const WelcomeCard: React.FC<{ onLogin: () => void; onClose: () => void }> = ({ onLogin, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [reading, setReading] = useState(false);
  useBackClose(true, onClose);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    ref.current?.focus(); // bukan tombol X, supaya pembaca layar membaca judulnya dulu
    try {
      sessionStorage.setItem(SEEN, '1');
    } catch {
      // penyimpanan diblokir: muncul lagi saat halaman dimuat ulang
    }
  }, []);

  return (
    <dialog
      ref={ref}
      tabIndex={-1}
      aria-labelledby="judul-sapa"
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
      onKeyDown={() => setReading(true)}
      className="m-auto w-[calc(100%-2rem)] max-w-sm overflow-hidden rounded-3xl border border-white/80 bg-white/70 text-[#262320] shadow-2xl outline-none backdrop-blur-xl transition duration-300 starting:opacity-0 starting:translate-y-3 motion-reduce:transition-none backdrop:bg-[#262320]/25"
    >
      <div
        // Mouse yang kebetulan diam di tengah layar juga memicu pointermove, tetapi tanpa jarak.
        onPointerMove={(e) => { if (e.movementX || e.movementY) setReading(true); }}
        onPointerDown={() => setReading(true)}
        onPointerLeave={() => setReading(false)}
        className="p-6"
      >
        <span className="flex h-11 w-11 items-center justify-center rounded-full bg-emerald-700 text-white">
          <PawPrint className="h-5 w-5" aria-hidden="true" />
        </span>
        <h2 id="judul-sapa" className="mt-3.5 font-editorial text-xl font-semibold leading-snug">Anabulmu sudah punya tag QR ShortTail?</h2>
        <p className="mt-1.5 text-[15px] leading-relaxed text-[#3F3A35]">Masuk dengan nomor WA yang terdaftar, lalu perbarui datanya sendiri.</p>
        <button type="button" onClick={onLogin} className="mt-5 min-h-12 w-full cursor-pointer rounded-xl bg-emerald-700 px-4 text-[15px] font-semibold text-white transition-colors hover:bg-emerald-800">
          Masuk &amp; perbarui data
        </button>
        <button type="button" onClick={onClose} aria-label="Tutup ajakan masuk akun" className="absolute right-2 top-2 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full hover:bg-white/60">
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </div>
      <div
        aria-hidden="true"
        onAnimationEnd={onClose}
        style={{ animationPlayState: reading ? 'paused' : 'running' }}
        className="absolute inset-x-0 bottom-0 h-1 origin-left animate-[habis_5s_linear_forwards] bg-emerald-700"
      />
    </dialog>
  );
};
