import { useEffect, useRef, type ReactNode } from 'react';

// Komponen bersama bergaya Aurora Krem Emas. Tombol dan isian setinggi 48 px, jarak antar tombol 8 px (gap-2).
const control = 'inline-flex min-h-12 items-center justify-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors disabled:pointer-events-none disabled:opacity-60';
/** Tombol biasa: putih, garis emas tipis, teks hijau. */
export const btn = `${control} border border-line bg-white text-green hover:bg-green-soft/40`;
/** Tombol utama: satu per layar atau per kartu yang menunggu tindakan. */
export const btnPrimary = `${control} bg-gradient-to-r from-green to-green-deep text-on-green shadow-sm hover:from-green-deep hover:to-green-deep`;
/** Tombol bahaya: putih, teks merah. */
export const btnDanger = `${control} border border-red-200 bg-white text-red-700 hover:bg-red-50`;
export const input =
  'min-h-12 w-full rounded-xl border border-line bg-white px-4 text-base text-ink placeholder:text-ink-muted/70 focus:border-green focus:outline-none focus:ring-2 focus:ring-green/30 disabled:opacity-60 md:text-sm';
/** Kartu: padding sama di semua sisi (16 px di HP, 24 px di layar lebar). */
export const card = 'card-surface p-4 md:p-6';

export const rpNumber = (value: string) => Number(value.replace(/\D/g, '')) || 0;

export function PageTitle({ children }: { children: ReactNode }) {
  return <h1 className="text-2xl font-bold text-ink">{children}</h1>;
}

export function Labeled({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-2 text-sm font-medium ${className}`}>
      {label}
      {children}
    </label>
  );
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
      {message}
    </p>
  );
}

/** Dialog modal bawaan browser: fokus terkunci di dalam, Esc menutup. */
export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="card-surface m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-2rem))] overflow-y-auto p-4 text-ink backdrop:bg-ink/50 md:p-6"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
        <h2 className="text-lg font-bold">{title}</h2>
        <button type="button" aria-label="Tutup" onClick={onClose} className={`${btn} w-12 px-0`}>
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}
