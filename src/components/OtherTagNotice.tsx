import React from 'react';

/** Tampil di halaman kelola bila semua anabul pelanggan memakai jenis tag yang lain. */
export const OtherTagNotice: React.FC<{ label: string; href: string }> = ({ label, href }) => (
  <div className="w-full bg-white rounded-3xl p-6 border border-slate-200 shadow-sm text-center space-y-4">
    <p className="text-sm font-bold text-slate-800">Anabul Anda memakai tag {label}. Data anabulnya diatur di halaman itu.</p>
    <a href={href} className="inline-flex items-center justify-center min-h-[44px] px-5 bg-[#1E5186] hover:bg-[#163f68] text-white text-sm font-bold rounded-xl transition-colors">
      Buka halaman {label}
    </a>
  </div>
);
