import React from 'react';
import { agreementBlocks, type MyAgreement } from '../../lib/agreement';
import { tanggal } from '../../lib/reseller';
import { Signature } from './SignaturePad';

const STYLE = {
  judul: 'font-editorial text-xl font-semibold text-center',
  pasal: 'font-bold pt-3 break-after-avoid',
  butir: 'pl-7 -indent-5',
  teks: '',
};

/** Isi perjanjian beserta tanda tangannya. Dipakai di layar dan saat dicetak. */
export const AgreementPaper: React.FC<{ agreement: MyAgreement; logo: string | null }> = ({ agreement: a, logo }) => (
  <div className="space-y-2 text-sm leading-relaxed break-words text-[#262320]">
    {agreementBlocks(a.text ?? '').map((block, n) => {
      const Tag = block.kind === 'judul' ? 'h2' : block.kind === 'pasal' ? 'h3' : 'p';
      return <Tag key={n} className={STYLE[block.kind]}>{block.text}</Tag>;
    })}
    {a.signature && (
      <div className="grid grid-cols-2 gap-4 pt-6 break-inside-avoid">
        <div className="space-y-1">
          <p className="font-bold">PIHAK PERTAMA</p>
          <div className="h-32 flex items-center">
            {a.stamped_at ? (
              <div aria-label="Stempel ShortTail" className="-rotate-6 w-28 h-28 rounded-full border-4 border-double border-emerald-700 text-emerald-800 flex flex-col items-center justify-center text-center [print-color-adjust:exact]">
                {logo && <img src={logo} alt="" className="w-10 h-10 object-contain" />}
                <strong className="text-[11px] leading-tight">DISETUJUI</strong>
                <span className="text-[10px] leading-tight">ShortTail.id</span>
                <span className="text-[10px] leading-tight">{tanggal(a.stamped_at)}</span>
              </div>
            ) : <p className="text-[#6B635A]">Menunggu tanda tangan ShortTail</p>}
          </div>
          <p className="font-bold">ShortTail.id</p>
          {a.stamped_at && <p>{tanggal(a.stamped_at)}</p>}
        </div>
        <div className="space-y-1 min-w-0">
          <p className="font-bold">PIHAK KEDUA</p>
          <div className="h-32 flex items-center"><Signature path={a.signature} className="w-full max-h-32" /></div>
          <p className="font-bold">{a.store.owner}</p>
          <p>{a.store.name}</p>
          <p>{tanggal(a.signed_at!)}</p>
        </div>
      </div>
    )}
  </div>
);
