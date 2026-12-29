import React from 'react';
import { ArrowRight } from 'lucide-react';
import { hasSavedLogin } from '../lib/customerAuth';

/** Ajakan di bawah kartu halaman QR. Tamu ke halaman depan toko; yang sudah login ke profilnya sendiri, bukan ke data di link. */
export const UpdatePetLink: React.FC<{ subject: string; name: string }> = ({ subject, name }) => (
  <a
    href={hasSavedLogin() ? '/?page=profil' : '/'}
    className="mt-4 w-full min-h-[44px] px-4 py-3 bg-white hover:bg-sky-50 border border-[#1E5186] rounded-2xl flex items-center justify-between gap-3 text-sm text-[#1E5186] transition-colors"
  >
    <span className="min-w-0 break-words leading-snug">
      <strong className="block font-bold text-slate-800">{subject} <span translate="no">{name}</span> sudah berubah?</strong>{' '}
      Perbarui datanya di ShortTail.id
    </span>
    <ArrowRight className="w-5 h-5 shrink-0" aria-hidden="true" />
  </a>
);
