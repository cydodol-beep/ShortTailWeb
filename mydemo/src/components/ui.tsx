import { useEffect, useRef, type ReactNode } from 'react';

// Komponen kecil bergaya Sketchbook untuk Kasir dan Pesanan. Target sentuh minimal 44 px.
export const btn =
  'sketch-press inline-flex min-h-11 items-center justify-center rounded-lg border-2 border-ink px-3 text-sm font-semibold disabled:pointer-events-none disabled:opacity-50';
export const input = 'min-h-11 w-full rounded-lg border-2 border-ink bg-white px-3 text-base disabled:opacity-60 md:text-sm';

export const rpNumber = (value: string) => Number(value.replace(/\D/g, '')) || 0;

export function Labeled({ label, children, className = '' }: { label: string; children: ReactNode; className?: string }) {
  return (
    <label className={`flex flex-col gap-1 text-sm font-medium ${className}`}>
      {label}
      {children}
    </label>
  );
}

export function ErrorLine({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border-2 border-red-700 bg-red-50 p-3 text-sm text-red-800">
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
      className="sketch-card m-auto max-h-[90dvh] w-[min(32rem,calc(100vw-1.5rem))] overflow-y-auto p-4 text-ink backdrop:bg-ink/50"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="font-display text-lg font-semibold">{title}</h2>
        <button type="button" aria-label="Tutup" onClick={onClose} className={`${btn} w-11 bg-white`}>
          ✕
        </button>
      </div>
      {children}
    </dialog>
  );
}
