import React, { useEffect, useRef, useState } from 'react';

interface MenuProps {
  /** Nama untuk pembaca layar bila isi tombolnya bukan tulisan yang jelas. */
  label?: string;
  trigger: React.ReactNode;
  buttonClass: string;
  className?: string;
  /** Letak isi dan sudut asal gerakannya, mis. "top-full right-0 origin-top-right". */
  place: string;
  children: React.ReactNode;
}

/** Isi menu tumbuh dari tombol yang membukanya. Tertutup oleh pilihan, Escape, atau ketukan di luar. */
export const Menu: React.FC<MenuProps> = ({ label, trigger, buttonClass, className = '', place, children }) => {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', outside);
    return () => document.removeEventListener('pointerdown', outside);
  }, [open]);

  return (
    <div
      ref={root}
      className={`relative ${className}`}
      onKeyDown={(e) => { if (open && e.key === 'Escape') { e.stopPropagation(); setOpen(false); button.current?.focus(); } }}
      onBlur={(e) => { if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
    >
      <button ref={button} type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen(!open)} className={buttonClass}>{trigger}</button>
      <div
        data-menu-isi
        onClick={(e) => { if ((e.target as Element).closest('button, a')) setOpen(false); }}
        className={`absolute z-20 rounded-2xl border border-[#E5DDD2] bg-white shadow-xl transition-[opacity,scale,visibility] duration-200 ease-[cubic-bezier(.16,1,.3,1)] motion-reduce:transition-none ${place} ${open ? '' : 'invisible scale-75 opacity-0'}`}
      >
        {children}
      </div>
    </div>
  );
};
