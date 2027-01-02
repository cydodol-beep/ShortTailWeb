import React, { useEffect, useRef, useState } from 'react';
import { Gift, PawPrint, ShoppingBag, X } from 'lucide-react';
import { useBackClose } from '../lib/backClose';
import type { MyPoints, Program } from '../lib/points';
import { formatRupiah } from '../lib/utils';
import { Mascot } from './Points';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';
const HINT = 'shorttail_ajakan_poin';
const TOUR = 'shorttail_panduan_poin_';
// Penyimpanan diblokir = dianggap sudah dilihat, supaya tidak muncul terus.
const seen = (store: 'localStorage' | 'sessionStorage', key: string) => { try { return !!window[store].getItem(key); } catch { return true; } };
const mark = (store: 'localStorage' | 'sessionStorage', key: string) => { try { window[store].setItem(key, '1'); } catch { /* penyimpanan diblokir */ } };

/** Penjelasan singkat cara kerja poin. `onLogin` hanya untuk tamu. */
const PointsHow: React.FC<{ rupiahPerPoint?: number; streakDays?: number; onLogin?: () => void; onClose: () => void }> = ({ rupiahPerPoint, streakDays, onLogin, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  useBackClose(true, onClose);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  const rows = [
    { Icon: ShoppingBag, title: 'Belanja dapat poin', text: `${rupiahPerPoint ? `Setiap ${formatRupiah(rupiahPerPoint)} dapat 1 poin. ` : ''}Poinnya masuk setelah paket dikirim.` },
    { Icon: PawPrint, title: 'Maskot ikut melangkah', text: streakDays ? `Pesan lagi dalam ${streakDays} hari supaya streak berlanjut dan badge terkumpul.` : 'Pesan lagi secara rutin supaya streak berlanjut dan badge terkumpul.' },
    { Icon: Gift, title: 'Pakai di keranjang', text: 'Pakai poin untuk hadiah saat checkout. Anda yang memilih, tidak otomatis.' },
  ];
  return (
    <dialog ref={ref} aria-labelledby="judul-cara-poin" onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="pointer-events-auto select-text mx-auto mb-0 mt-auto w-full max-w-[430px] max-h-[94dvh] overflow-y-auto rounded-t-[28px] bg-[#FFF9EC] text-left text-[#262320] backdrop:bg-[#0c2f2a]/80 sm:my-auto sm:rounded-[28px] transition duration-300 starting:translate-y-8 starting:opacity-0 motion-reduce:transition-none">
      <div className="relative p-5">
        <Mascot className="mx-auto w-24" />
        <button type="button" onClick={onClose} aria-label="Tutup penjelasan poin" className={`absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-full cursor-pointer hover:bg-black/5 ${FOCUS}`}><X className="h-5 w-5" aria-hidden="true" /></button>
        <h2 id="judul-cara-poin" className="mb-3 mt-1 text-center font-editorial text-2xl font-bold leading-tight">Belanja, kumpulkan, pakai</h2>
        <ol className="grid gap-2.5">
          {rows.map(({ Icon, title, text }) => (
            <li key={title} className="flex items-center gap-3 rounded-2xl bg-white p-3">
              <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-[14px] bg-[#FFF0C9] text-[#A15C12]"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <div><b className="block text-[15px]">{title}</b><span className="block text-sm leading-snug text-[#57504a]">{text}</span></div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={onLogin ?? onClose} className={`mt-4 min-h-12 w-full rounded-[14px] bg-emerald-700 font-bold text-white cursor-pointer hover:bg-emerald-800 ${FOCUS}`}>{onLogin ? 'Masuk dan kumpulkan poin' : 'Mengerti'}</button>
        {onLogin && <button type="button" onClick={onClose} className={`min-h-11 w-full text-sm font-bold text-[#57504a] cursor-pointer ${FOCUS}`}>Nanti saja</button>}
      </div>
    </dialog>
  );
};

/** Tombol tanda tanya di kartu poin. */
export const PointsHelp: React.FC<{ mine: MyPoints; className?: string }> = ({ mine, className = '' }) => {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label="Cara kerja poin" title="Cara kerja poin" className={`grid h-11 w-11 shrink-0 place-items-center rounded-full cursor-pointer ${FOCUS} ${className}`}>
        <span aria-hidden="true" className="grid h-7 w-7 place-items-center rounded-full border-2 border-[#D79A1E] bg-white text-[15px] font-extrabold text-[#7a4b00]">?</span>
      </button>
      {open && <PointsHow rupiahPerPoint={mine.rupiah_per_point} streakDays={mine.streak_days} onClose={() => setOpen(false)} />}
    </>
  );
};

/** Ajakan untuk tamu di halaman depan. Ditutup = tidak muncul lagi di kunjungan ini. */
export const PointsHint: React.FC<{ program: Program; onLogin: () => void }> = ({ program, onLogin }) => {
  const [hidden, setHidden] = useState(() => seen('sessionStorage', HINT));
  const [open, setOpen] = useState(false);
  const hide = () => { mark('sessionStorage', HINT); setHidden(true); };
  if (hidden) return null;
  return (
    <div className="mt-2 flex w-fit items-center gap-2 transition duration-500 starting:translate-y-3 starting:opacity-0 motion-reduce:transition-none">
      <Mascot className="w-16 shrink-0 min-[390px]:w-20 sm:w-24" />
      <div className="pointer-events-auto relative rounded-[18px] border-2 border-[#F5C860] bg-[#FFF9EC] shadow-lg before:absolute before:-left-[9px] before:top-1/2 before:h-3.5 before:w-3.5 before:-translate-y-1/2 before:rotate-45 before:border-b-2 before:border-l-2 before:border-[#F5C860] before:bg-[#FFF9EC]">
        <button type="button" onClick={() => setOpen(true)} className={`relative block rounded-[16px] py-2 pl-3.5 pr-11 text-left text-sm leading-snug cursor-pointer ${FOCUS}`}>
          <b className="block whitespace-nowrap text-[15px] font-extrabold text-[#262320]">Belanja dapat poin!</b>
          <span className="font-bold text-emerald-900 underline">Lihat caranya</span>
        </button>
        <button type="button" onClick={hide} aria-label="Tutup ajakan poin" className={`absolute right-0 top-0 grid h-11 w-11 place-items-center rounded-full cursor-pointer ${FOCUS}`}><X className="h-4 w-4" aria-hidden="true" /></button>
      </div>
      {open && <PointsHow rupiahPerPoint={program.rupiah_per_point} onLogin={() => { hide(); onLogin(); }} onClose={() => setOpen(false)} />}
    </div>
  );
};

type Page = 'store' | 'profil';
/** Yang sedang terlihat: tombol akun dan keranjang ada dua, di menu atas dan menu bawah. */
const target = (name: string) => [...document.querySelectorAll(`[data-tur="${name}"]`)].find((e) => e.getClientRects().length);

/** Panduan tiga langkah, satu kali di tiap HP untuk tiap pelanggan. `onPage` memindah halaman tanpa menambah riwayat. */
export const PointsTour: React.FC<{ mine: MyPoints; customerId: string; page: Page; onPage: (page: Page) => void }> = ({ mine, customerId, page, onPage }) => {
  const [hidden, setHidden] = useState(() => seen('localStorage', TOUR + customerId));
  const [step, setStep] = useState(0);
  const [area, setArea] = useState<{ x: number; y: number; w: number; h: number } | null>(null);
  const [start] = useState(page);
  const box = useRef<HTMLDialogElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  const end = () => {
    mark('localStorage', TOUR + customerId);
    setHidden(true);
    onPage(start);
    window.scrollTo({ top: 0 });
  };
  useBackClose(!hidden, end);

  const steps: { at: string; page: Page; title: string; text: string }[] = [
    { at: 'akun', page: start, title: 'Ini poinmu!', text: mine.visit_points ? `Buka toko setiap hari, dapat ${mine.visit_points} poin. Belanja, dapat lebih banyak.` : 'Belanja untuk mengumpulkan poin. Jumlahnya selalu terlihat di sini.' },
    { at: 'peta', page: 'profil', title: 'Ayo melangkah bersamaku', text: `Setiap pesanan, aku maju satu langkah. Pesan lagi dalam ${mine.streak_days} hari supaya streak tidak putus.` },
    { at: 'keranjang', page: start, title: 'Pakai poin di keranjang', text: 'Kalau poinnya cukup, hadiahnya ditawarkan sebelum checkout. Mau dipakai atau disimpan, terserah kamu.' },
  ];
  const now = steps[step];

  useEffect(() => { if (!hidden && !box.current?.open) box.current?.showModal(); }, [hidden]);
  useEffect(() => {
    if (hidden) return;
    onPage(now.page);
    next.current?.focus({ preventScroll: true });
    let frame = 0, scrolled = now.at !== 'peta', last = '';
    // Diukur terus: gambar yang baru termuat atau layar yang diputar menggeser letaknya.
    const follow = () => {
      const el = target(now.at);
      if (el) {
        if (!scrolled) { el.scrollIntoView({ block: 'end' }); scrolled = true; }
        const { x, y, width: w, height: h } = el.getBoundingClientRect();
        const key = [x, y, w, h].map(Math.round).join();
        if (key !== last) { last = key; setArea({ x, y, w, h }); }
      }
      frame = requestAnimationFrame(follow);
    };
    follow();
    return () => cancelAnimationFrame(frame);
  }, [step, hidden]);

  if (hidden) return null;
  const screen = document.documentElement.clientWidth; // tanpa batang gulir
  const width = Math.min(380, screen - 24);
  const above = !!area && area.y + area.h / 2 > window.innerHeight / 2;
  return (
    <dialog ref={box} aria-labelledby="judul-panduan" aria-describedby="isi-panduan" onClose={end} className="fixed inset-0 h-dvh w-screen max-h-none max-w-none overflow-hidden bg-transparent text-[#262320] backdrop:bg-transparent">
      {area && <div aria-hidden="true" className="pt-sorot" style={{ left: area.x - 4, top: area.y - 4, width: area.w + 8, height: area.h + 8 }} />}
      <div
        className="absolute flex items-end"
        style={area ? { width, left: Math.max(12, Math.min(area.x + area.w / 2 - width / 2, screen - width - 12)), ...(above ? { bottom: Math.min(window.innerHeight - area.y + 16, window.innerHeight - 200) } : { top: area.y + area.h + 16 }) } : { width, left: 12, bottom: 90 }}
      >
        <Mascot className="z-10 -mr-2.5 w-[88px] shrink-0" />
        <div className="min-w-0 flex-1 rounded-[18px] border-2 border-[#F5C860] bg-[#FFF9EC] pb-2.5 pl-5 pr-3.5 pt-3.5 shadow-xl">
          <div aria-live="polite">
            <h2 id="judul-panduan" className="text-[17px] font-bold leading-tight">{now.title}</h2>
            <p id="isi-panduan" className="mt-1 text-sm leading-snug text-[#4B453F]">{now.text}</p>
          </div>
          <div className="mt-2 flex items-center gap-1">
            <span role="img" aria-label={`Langkah ${step + 1} dari ${steps.length}`} className="flex flex-1 gap-1.5">{steps.map((s, i) => <i key={s.at} className={`h-2 rounded-full ${i === step ? 'w-5 bg-[#F0A51E]' : 'w-2 bg-[#E3D6BC]'}`} />)}</span>
            {step < steps.length - 1 && <button type="button" onClick={end} className={`min-h-11 rounded-xl px-3 text-sm font-bold text-[#57504a] cursor-pointer ${FOCUS}`}>Lewati</button>}
            <button ref={next} type="button" onClick={() => (step < steps.length - 1 ? setStep(step + 1) : end())} className={`min-h-11 rounded-xl bg-emerald-700 px-4 text-sm font-bold text-white cursor-pointer hover:bg-emerald-800 ${FOCUS}`}>{step < steps.length - 1 ? 'Lanjut' : 'Selesai'}</button>
          </div>
        </div>
      </div>
    </dialog>
  );
};
