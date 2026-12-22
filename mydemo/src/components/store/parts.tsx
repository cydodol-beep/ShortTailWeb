import { useEffect, useRef, useState, type ReactNode } from 'react';

import { btn, btnPrimary, input } from '../ui';

// Komponen dasar WebStore, memakai komponen bersama Aurora Krem Emas (components/ui.tsx).
export const primaryBtn = btnPrimary;
export const secondaryBtn = btn;
export const field = input;

const ICONS = {
  cart: 'M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.7a2 2 0 0 0 2-1.5L21 8H6M9.5 20.5h.01M17 20.5h.01',
  package: 'M12 3 4 7v10l8 4 8-4V7l-8-4ZM4 7l8 4 8-4M12 11v10',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14ZM20 20l-4-4',
  chat: 'M4 5h16v11H9l-5 4V5Z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-4 3.5-6 8-6s8 2 8 6',
  close: 'M6 6l12 12M18 6 6 18',
} as const;

export function Icon({ name, className = 'size-5' }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className}>
      <path d={ICONS[name]} />
    </svg>
  );
}

export function StoreError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-xl border border-red-300 bg-red-50 p-4 text-sm text-red-800">
      {message}
    </p>
  );
}

/** Foto produk persegi. Ikon paket tampil jika belum ada foto atau fotonya gagal dimuat. */
export function ProductImage({ src, alt, eager = false, className = '' }: { src: string | null; alt: string; eager?: boolean; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null);
  const show = src && failed !== src;
  return (
    <div className={`grid aspect-square place-items-center overflow-hidden bg-cream text-gold ${className}`}>
      {show ? (
        <img src={src} alt={alt} loading={eager ? 'eager' : 'lazy'} decoding="async" onError={() => setFailed(src)} className="size-full object-cover" />
      ) : (
        <Icon name="package" className="size-1/3" />
      )}
    </div>
  );
}

/** Dialog bawaan browser: di atas semua lapisan, fokus terkunci, Esc dan klik latar menutup. */
export function StoreDialog({ title, side = false, wide = false, onClose, children, footer }: { title: string; side?: boolean; wide?: boolean; onClose: () => void; children: ReactNode; footer?: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    return () => dialog?.close();
  }, []);
  const shape = side
    ? 'store-drawer ml-auto mr-0 my-0 h-dvh max-h-dvh w-full max-w-md'
    : `m-0 h-dvh max-h-dvh w-full max-w-none sm:m-auto sm:h-fit sm:max-h-[90dvh] sm:rounded-3xl ${wide ? 'sm:max-w-3xl' : 'sm:max-w-lg'}`;
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        // Esc di dialog yang menumpuk hanya menutup dialog teratas.
        e.stopPropagation();
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === ref.current) onClose();
      }}
      className={`${shape} overflow-hidden bg-white text-ink backdrop:bg-ink/50`}
    >
      <div className={`flex flex-col ${side ? 'h-full' : 'h-full sm:h-auto sm:max-h-[90dvh]'}`}>
        <div className="flex items-center justify-between gap-4 border-b border-line py-2 pl-4 pr-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
          <h2 className="text-lg font-bold">{title}</h2>
          <button type="button" aria-label="Tutup" onClick={onClose} className="grid size-12 place-items-center rounded-full hover:bg-cream">
            <Icon name="close" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto overscroll-contain p-4">{children}</div>
        {footer && <div className="border-t border-line p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>}
      </div>
    </dialog>
  );
}

/**
 * Tombol − jumlah +. Ketukan cepat dikumpulkan dulu, baru dikirim sekali.
 * Menurunkan sampai di bawah min tidak bisa; menghapus memakai tombol sendiri kecuali min = 0.
 */
export function Stepper({ value, max, min = 1, label, delay = 400, onCommit }: { value: number; max: number; min?: number; label: string; delay?: number; onCommit: (quantity: number) => Promise<unknown> | void }) {
  const [draft, setDraft] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<number | null>(null);
  const commit = useRef(onCommit);
  commit.current = onCommit;

  const flush = () => {
    window.clearTimeout(timer.current);
    if (pending.current === null) return;
    const quantity = pending.current;
    pending.current = null;
    // Setelah dijawab server, tampilkan jumlah dari server, termasuk saat perubahan ditolak.
    void Promise.resolve(commit.current(quantity)).finally(() => {
      if (pending.current === null) setDraft(null);
    });
  };
  // Jika dialog ditutup sebelum sempat terkirim, kirim sekarang.
  useEffect(() => () => flush(), []);

  const shown = draft ?? value;
  const change = (step: 1 | -1) => {
    // pending lebih baru daripada angka di layar saat ketukan sangat cepat.
    const next = Math.max(min, Math.min((pending.current ?? shown) + step, max));
    if (delay === 0) return void onCommit(next);
    setDraft(next);
    pending.current = next;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, delay);
  };
  const round = 'grid size-12 place-items-center rounded-full text-xl font-semibold text-green-deep hover:bg-green-soft disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent';
  return (
    <div role="group" aria-label={label} className="inline-flex items-center rounded-full border border-green bg-green-soft">
      <button type="button" aria-label="Kurangi" disabled={shown <= min} onClick={() => change(-1)} className={round}>
        −
      </button>
      <output className="min-w-8 text-center font-semibold tabular-nums">{shown}</output>
      <button type="button" aria-label="Tambah" disabled={shown >= max} onClick={() => change(1)} className={round}>
        +
      </button>
    </div>
  );
}
