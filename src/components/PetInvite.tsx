import React from 'react';
import { Check, PawPrint, X } from 'lucide-react';

/** Ajakan mengisi nama dan foto anabul untuk pelanggan yang sudah memesan. `saved`: pesan sesudah tersimpan. */
export const PetInvite: React.FC<{ saved: string; onOpen: () => void; onClose?: () => void }> = ({ saved, onOpen, onClose }) => (
  <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-4 flex items-start gap-3">
    <span className="w-10 h-10 rounded-full bg-emerald-600 text-white flex items-center justify-center shrink-0">
      {saved ? <Check className="w-5 h-5" aria-hidden="true" /> : <PawPrint className="w-5 h-5" aria-hidden="true" />}
    </span>
    <div className="flex-1 min-w-0 text-left">
      <p role="status" className="text-sm font-bold text-emerald-950 break-words">{saved || 'Satu langkah lagi: kenalkan anabul Anda'}</p>
      <p className="text-xs text-emerald-900 mt-0.5">{saved ? 'Terima kasih! Datanya bisa dilihat di halaman Profil.' : 'Cukup nama dan satu foto, supaya kami mengenal anabul Anda.'}</p>
      {!saved && (
        <button type="button" onClick={onOpen} className="mt-3 min-h-11 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer transition-colors">
          Isi nama &amp; foto
        </button>
      )}
    </div>
    {onClose && (
      <button type="button" onClick={onClose} aria-label="Tutup ajakan anabul" className="w-11 h-11 -mt-2 -mr-2 flex items-center justify-center text-emerald-900 hover:text-emerald-950 cursor-pointer shrink-0">
        <X className="w-4 h-4" />
      </button>
    )}
  </div>
);
