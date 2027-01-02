import React, { useEffect, useRef, useState } from 'react';
import { Coins, Gift, Ticket, Truck } from 'lucide-react';
import { PointsHelp } from './PointsGuide';
import { useBackClose } from '../lib/backClose';
import { levelOf, MAP_STEPS, mapStep, minSpend, offers, streakLeft, type MyPoints, type Program, type Reward } from '../lib/points';
import { formatRupiah } from '../lib/utils';
import { MASCOT_DRAWING } from './mascotDrawing';

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';
const num = (n: number) => n.toLocaleString('id-ID');
const still = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const center = (el: Element): [number, number] => { const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; };

/** Gambar yang dirujuk semua maskot dan badge. Dipasang sekali di App. */
export const MascotDrawing = () => (
  <svg width="0" height="0" aria-hidden="true" className="absolute"><defs dangerouslySetInnerHTML={{ __html: MASCOT_DRAWING }} /></svg>
);

export const Mascot = React.forwardRef<HTMLDivElement, { className?: string; style?: React.CSSProperties }>(({ className = '', style }, ref) => (
  <div ref={ref} className={`mk ${className}`} style={style} aria-hidden="true">
    <svg viewBox="60 0 480 386"><g className="mk-napas"><use href="#mk-maskot" x="60" y="0" width="480" height="386" /></g></svg>
  </div>
));

const BADGE_COLORS = ['#CD8B5C', '#A9B6C4', '#F0B429', '#EE7F95'];
const Badge: React.FC<{ index: number; locked?: boolean; className: string }> = ({ index, locked, className }) => (
  <div aria-hidden="true" className={`pt-badge ${locked ? 'pt-terkunci' : ''} ${className}`} style={{ '--w': BADGE_COLORS[index % 4] } as React.CSSProperties}>
    <i><b /></i>
    <span><svg viewBox="0 0 370 385"><use href="#mk-muka" width="370" height="385" /></svg></span>
  </div>
);

/** Percikan bintang. `into`: jendela yang sedang terbuka, supaya tampil di atasnya. */
function sparkle([x, y]: [number, number], count: number, into: Element = document.body) {
  if (still()) return;
  for (let i = 0; i < count; i++) {
    const e = document.createElement('i');
    e.className = 'pt-percik';
    e.style.cssText = `left:${x}px;top:${y}px;background:${['#FFC53D', '#FFF0B8', '#F2786B', '#7FD1AE'][i % 4]}`;
    into.append(e);
    const a = Math.random() * 6.3, r = 50 + Math.random() * 120;
    e.animate([
      { transform: 'translate(-50%,-50%) scale(0)' },
      { transform: `translate(${Math.cos(a) * r}px,${Math.sin(a) * r - 40}px) scale(${0.6 + Math.random()}) rotate(120deg)`, offset: 0.6 },
      { transform: `translate(${Math.cos(a) * r * 1.1}px,${Math.sin(a) * r + 50}px) scale(0) rotate(240deg)` },
    ], { duration: 900 + Math.random() * 700, easing: 'cubic-bezier(.15,.8,.4,1)' }).onfinish = () => e.remove();
  }
}

const Popup: React.FC<{ title: string; onClose: () => void; children: React.ReactNode; button: string; box?: React.RefObject<HTMLDialogElement | null> }> = ({ title, onClose, children, button, box }) => {
  const own = useRef<HTMLDialogElement>(null);
  const ref = box ?? own;
  useBackClose(true, onClose);
  useEffect(() => { if (!ref.current?.open) ref.current?.showModal(); }, []);
  return (
    <dialog ref={ref} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }} className="m-auto w-[calc(100%-2rem)] max-w-[360px] overflow-hidden rounded-[28px] bg-[#FFF9EC] text-center text-[#262320] backdrop:bg-[#0c2f2a]/80">
      <div className="p-6">
        {children}
        <button type="button" onClick={onClose} className={`mt-5 min-h-12 w-full rounded-[14px] bg-emerald-700 hover:bg-emerald-800 font-bold text-white cursor-pointer ${FOCUS}`}>{button}</button>
      </div>
    </dialog>
  );
};

/** Poin harian: koin masuk ke kantong. Bisa ditutup kapan saja, poinnya sudah tersimpan. */
export const CoinPopup: React.FC<{ added: number; name: string; onClose: () => void }> = ({ added, name, onClose }) => {
  const box = useRef<HTMLDialogElement>(null);
  const [shown, setShown] = useState(() => (still() ? added : 0));
  const coins = Math.min(added, 8);

  useEffect(() => {
    const d = box.current;
    if (!d || still()) return;
    let live = true;
    const wait = (ms: number) => new Promise((done) => setTimeout(done, ms));
    void (async () => {
      await wait(350);
      await Promise.all([...d.querySelectorAll('.pt-koin')].map(async (coin, i) => {
        await wait(i * 230);
        if (!live) return;
        const x = 150 + (i % 2 ? 1 : -1) * (35 + (i % 3) * 22);
        await coin.animate([
          { opacity: 1, transform: `translate(${x}px,-30px) scale(1,1)`, easing: 'ease-out' },
          { opacity: 1, transform: `translate(${(x + 150) / 2}px,-62px) scale(.15,1)`, offset: 0.3, easing: 'ease-in' },
          { opacity: 1, transform: 'translate(150px,70px) scale(1,1)', offset: 0.7, easing: 'linear' },
          { opacity: 1, transform: 'translate(150px,205px) scale(.5,1)' },
        ], { duration: 720 }).finished.catch(() => {});
        if (!live) return;
        setShown(Math.round((added * (i + 1)) / coins));
        d.querySelectorAll('.pt-kantong').forEach((e) => e.animate([{ transform: 'none' }, { transform: 'scale(1.09,.9)' }, { transform: 'scale(.97,1.04)' }, { transform: 'none' }], 260));
      }));
      if (!live) return;
      d.querySelector('.mk')?.animate([{ transform: 'none' }, { transform: 'translateY(-34px) rotate(-6deg)' }, { transform: 'none' }, { transform: 'translateY(-16px)' }, { transform: 'none' }], 800);
      sparkle(center(d.querySelector('.pt-kantong:last-child')!), 40, d);
    })();
    return () => { live = false; };
  }, []);

  return (
    <Popup title={`Poin harian: ${added} poin`} button="Lanjut" onClose={onClose} box={box}>
      <div className="relative mb-1 h-[262px]">
        <Mascot className="absolute bottom-0 left-0 w-32" />
        <svg viewBox="0 -15 300 315" aria-hidden="true" className="absolute bottom-0 right-0 h-[215px] w-[205px] overflow-visible">
          <g className="pt-kantong"><ellipse cx="150" cy="150" rx="74" ry="19" fill="#4d1219" /></g>
          {Array.from({ length: coins }, (_, i) => (
            <g key={i} className="pt-koin" opacity="0">
              <circle r="25" fill="#C77F0A" /><circle r="25" cy="-3" fill="#FFC53D" /><circle r="19" cy="-3" fill="none" stroke="#E39A12" strokeWidth="2.5" />
              <g fill="#B86E00"><ellipse cy="3" rx="8" ry="6.5" /><circle cx="-9" cy="-5" r="3.3" /><circle cx="-3.3" cy="-10" r="3.3" /><circle cx="3.3" cy="-10" r="3.3" /><circle cx="9" cy="-5" r="3.3" /></g>
            </g>
          ))}
          <g className="pt-kantong">
            <path d="M76 150C84 172 216 172 224 150 226 166 214 178 222 192 276 232 262 292 208 292H92C38 292 24 232 78 192 86 178 74 166 76 150Z" fill="#D9364A" stroke="#7a1c29" strokeWidth="4" strokeLinejoin="round" />
            <path d="M58 232Q56 268 92 278" fill="none" stroke="#fff" strokeOpacity=".4" strokeWidth="8" strokeLinecap="round" />
            <path d="M79 190Q150 210 221 190" fill="none" stroke="#FFC53D" strokeWidth="9" strokeLinecap="round" />
            <path d="M212 194q22 8 18 32M212 194q34 0 38 22" fill="none" stroke="#FFC53D" strokeWidth="6" strokeLinecap="round" />
            <g fill="#FFF1DC"><ellipse cx="150" cy="255" rx="20" ry="16" /><circle cx="127" cy="236" r="8" /><circle cx="142" cy="225" r="8" /><circle cx="159" cy="225" r="8" /><circle cx="174" cy="236" r="8" /></g>
          </g>
        </svg>
      </div>
      <p aria-hidden="true" className="font-editorial text-[46px] font-bold leading-tight tabular-nums text-[#B45309]">+{shown} poin</p>
      <p className="mt-1 text-[15px] text-[#4B453F] break-words">Selamat datang lagi, {name}!</p>
    </Popup>
  );
};

const effect = (r: Reward) => (r.kind === 'discount' ? `Potong ${formatRupiah(r.value)}` : r.kind === 'shipping' ? `Ongkir gratis sampai ${formatRupiah(r.value)}` : `Dapat ${r.name}`);

/** Penawaran poin di atas tombol checkout. Sakelarnya mati sampai pelanggan memilih. */
export const PointsOffer: React.FC<{ mine: MyPoints; spend: number; name: string; picked: Reward | null; notice: string; disabled: boolean; onPick: (r: Reward | null) => void }> = ({ mine, spend, name, picked, notice, disabled, onPick }) => {
  const [open, setOpen] = useState(false);
  const mascot = useRef<HTMLDivElement>(null);
  const list = offers(mine, spend);
  const top = list.find((r) => r.id === picked?.id) ?? list[0];
  if (!top) return null;
  const pick = (r: Reward | null) => {
    onPick(r);
    if (!r || !mascot.current || still()) return;
    mascot.current.animate([{ transform: 'none' }, { transform: 'translateY(-14px) rotate(-6deg)' }, { transform: 'none' }], 420);
    sparkle(center(mascot.current), 16);
  };
  return (
    <section aria-label="Pakai poin" className={`rounded-[18px] border-2 px-3 py-2.5 text-slate-900 ${picked ? 'border-emerald-600 bg-[#DDF5E8]' : 'border-[#F5C860] bg-[#FFF3D6]'}`}>
      <div className="flex items-center gap-2.5">
        <Mascot ref={mascot} className="w-16 shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-base font-bold leading-tight break-words">{top.short ? `Poin ${name} bisa dipakai` : `${effect(top)}${picked ? '' : '?'}`}</p>
          <p className="text-[13px] text-[#57534e]">{top.short ? `Belanja ${formatRupiah(top.short)} lagi untuk ${top.name}` : `Pakai ${num(top.points)} dari ${num(mine.points)} poin`}</p>
        </div>
        {!top.short && (
          <button type="button" role="switch" aria-checked={!!picked} aria-label={`Pakai ${top.points} poin: ${top.name}`} disabled={disabled} onClick={() => pick(picked ? null : top)} className={`h-11 w-[62px] shrink-0 cursor-pointer rounded-full ${FOCUS}`}>
            <span className={`relative block h-[34px] rounded-full transition-colors ${picked ? 'bg-emerald-600' : 'bg-stone-500'}`}>
              <span className={`absolute left-1 top-1 h-[26px] w-[26px] rounded-full bg-white transition-transform ${picked ? 'translate-x-7' : ''}`} />
            </span>
          </button>
        )}
      </div>
      <p role="status" className={notice ? 'mt-1.5 text-[13px] font-semibold text-amber-900' : 'sr-only'}>{notice}</p>
      <div className="flex items-center">
      {list.length > 1 && (
        <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className={`min-h-11 text-sm font-bold text-emerald-900 underline cursor-pointer ${FOCUS}`}>
          {open ? 'Tutup pilihan' : `Lihat ${list.length} pilihan`}
        </button>
      )}
        <PointsHelp mine={mine} className="-mr-1.5 ml-auto" />
      </div>
      {open && list.length > 1 && (
        <fieldset disabled={disabled} className="grid gap-1.5 max-h-[30dvh] overflow-y-auto">
          <legend className="sr-only">Pilihan poin</legend>
          {[null, ...list].map((r) => (
            <label key={r?.id ?? 'simpan'} className={`flex min-h-[52px] items-center gap-2.5 rounded-xl border-2 bg-white px-3 py-1.5 text-[13px] has-focus-visible:outline-2 has-focus-visible:outline-emerald-600 ${r?.short ? 'opacity-70' : 'cursor-pointer'} ${(picked?.id ?? null) === (r?.id ?? null) ? 'border-emerald-600' : 'border-transparent'}`}>
              <input type="radio" name="pilihan-poin" className="h-5 w-5 shrink-0 accent-emerald-600" disabled={!!r?.short} checked={(picked?.id ?? null) === (r?.id ?? null)} onChange={() => { pick(r); setOpen(false); }} />
              <span className="flex-1 min-w-0 text-[#57534e]">
                <b className="block text-sm text-slate-900 break-words">{r ? r.name : 'Simpan poin dulu'}</b>
                {!r ? 'Poin tidak berkurang' : r.short ? `Belanja ${formatRupiah(r.short)} lagi` : 'Bisa dipakai sekarang'}
              </span>
              {r && <b className="text-amber-900">{num(r.points)} poin</b>}
            </label>
          ))}
        </fieldset>
      )}
    </section>
  );
};

/** Ajakan untuk tamu. Tidak memuat data pelanggan. */
export const PointsInvite: React.FC<{ program: Program }> = ({ program }) => (
  <div className="flex items-center gap-2.5 rounded-[18px] border-2 border-[#F5C860] bg-[#FFF3D6] px-3 py-2.5">
    <Mascot className="w-14 shrink-0" />
    <div>
      <p className="text-[15px] font-bold leading-tight text-slate-900">Masuk dan kumpulkan poin</p>
      <p className="text-[13px] text-[#57534e]">Setiap belanja {formatRupiah(program.rupiah_per_point)} dapat 1 poin.</p>
    </div>
  </div>
);

const SPOTS = [[45, 285], [145, 295], [245, 280], [345, 290], [350, 205], [250, 190], [150, 205], [50, 190], [55, 105], [155, 95], [255, 105], [350, 85]];
const ROAD = 'M45 285Q95 310 145 295T245 280T345 290Q395 250 350 205Q300 180 250 190T150 205T50 190Q5 150 55 105Q105 80 155 95T255 105T350 85';
const spot = (streak: number) => SPOTS[Math.max(mapStep(streak), 1) - 1];
const KINDS = {
  product: { Icon: Gift, color: 'bg-[#F7EBD3] text-[#A15C12]' },
  discount: { Icon: Ticket, color: 'bg-[#FBE0DC] text-[#B3261E]' },
  shipping: { Icon: Truck, color: 'bg-[#DCEEF0] text-[#14616B]' },
};
const day = (at: string) => new Date(at).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Asia/Jakarta' });

type Seen = { streak: number; level: number; badges: number };
/** Yang terakhir dilihat di HP ini, supaya maskot melompat dan badge baru dirayakan satu kali. */
function lastSeen(id: string, now: Seen): Seen | null {
  const key = `shorttail_petualangan_${id}`;
  try {
    const old = JSON.parse(localStorage.getItem(key) ?? 'null') as Seen | null;
    localStorage.setItem(key, JSON.stringify(now));
    return old;
  } catch {
    return null; // penyimpanan diblokir: tanpa perayaan
  }
}

/** Peta streak, level, daftar hadiah, dan koleksi badge di profil. */
export const Adventure: React.FC<{ mine: MyPoints; customerId: string; name: string }> = ({ mine, customerId, name }) => {
  const level = levelOf(mine);
  const step = mapStep(mine.streak);
  const left = streakLeft(mine);
  const [x, y] = spot(mine.streak);
  const walker = useRef<HTMLDivElement>(null);
  const [party, setParty] = useState<{ title: string; text: string; badge?: number } | null>(null);

  useEffect(() => {
    const now: Seen = { streak: mine.streak, level: level.index, badges: mine.badges.filter((b) => b.got).length };
    const old = lastSeen(customerId, now);
    if (!old) return;
    let live = true;
    const badge = now.badges > old.badges ? mine.badges.map((b) => b.got).lastIndexOf(true) : -1;
    const cheer = () => {
      if (!live) return;
      if (badge >= 0) setParty({ title: `Badge baru: ${mine.badges[badge].name}`, text: `Terima kasih sudah setia, ${name}!`, badge });
      else if (now.level > old.level) setParty({ title: `Naik ke level ${now.level + 1}`, text: `${name} sekarang ${level.name}.` });
    };
    const m = walker.current;
    if (now.streak <= old.streak || !m || still()) { cheer(); return; }
    const [fromX, fromY] = spot(old.streak);
    const scale = m.parentElement!.clientWidth / 400;
    const dx = (fromX - x) * scale, dy = (fromY - y) * scale, T = 'translate(-50%,-90%) ';
    void m.animate([
      { transform: `translate(${dx}px,${dy}px) ${T}` },
      { transform: `translate(${dx}px,${dy}px) ${T}scale(1.12,.82)`, offset: 0.2 },
      { transform: `translate(${dx / 2}px,${dy / 2 - 62 * scale}px) ${T}scale(.94,1.1) rotate(${dx > 0 ? -8 : 8}deg)`, offset: 0.6 },
      { transform: `${T}scale(1.14,.82)`, offset: 0.86 },
      { transform: T },
    ], { duration: 950, delay: 500, fill: 'backwards', easing: 'ease-in-out' }).finished.then(() => { if (live) { sparkle(center(m), 26); cheer(); } }, () => {});
    return () => { live = false; };
  }, [mine.streak, mine.total]);

  return (
    <div className="col-span-full min-w-0 space-y-6">
      <section aria-label="Petualangan" className="pt-dunia relative overflow-hidden rounded-[28px] p-5 text-[#FFF6E0] sm:p-7 grid gap-x-9 gap-y-4 md:grid-cols-[1fr_1.15fr] md:grid-rows-[1fr_auto_auto_1fr]">
        {Array.from({ length: 14 }, (_, i) => <i key={i} aria-hidden="true" className="pt-bintang" style={{ left: `${(i * 37 + 9) % 97}%`, top: `${(i * 53 + 6) % 92}%`, animationDelay: `${-i * 0.4}s` }} />)}
        <div className="relative flex min-w-0 items-center gap-3.5 md:self-end">
          <span aria-hidden="true" className="grid h-[62px] w-[62px] shrink-0 place-items-center rounded-full" style={{ background: `conic-gradient(#FFC53D ${level.percent}%, #ffffff22 0)` }}>
            <b className="grid h-[50px] w-[50px] place-items-center rounded-full bg-[#0f3a31] font-editorial text-[23px] text-[#FFD873]">{level.index + 1}</b>
          </span>
          <div className="min-w-0">
            <h3 className="font-editorial text-2xl font-bold leading-tight break-words">{name} si {level.name}</h3>
            <p className="text-sm text-[#CFE5D8]">{level.next ? `${num(level.next.need - mine.total)} poin belanja lagi menuju ${level.next.name}` : 'Level tertinggi'}</p>
          </div>
        </div>
        <p className="relative flex items-baseline gap-2"><b className="font-editorial text-[52px] leading-none tabular-nums text-[#FFD060]">{num(mine.points)}</b><span>poin bisa dipakai</span></p>
        <div data-tur="peta" className="relative mx-auto aspect-[400/330] scroll-mb-20 w-full max-w-[440px] md:col-start-2 md:row-start-1 md:row-span-4">
          <svg viewBox="0 0 400 330" role="img" aria-label={`Peta streak, langkah ${step} dari ${MAP_STEPS}`} className="block h-full w-full">
            <path d={ROAD} fill="none" stroke="#08251f" strokeWidth="17" strokeLinecap="round" />
            {step > 1 && <path pathLength="110" d={ROAD} fill="none" stroke="#FFC53D" strokeWidth="7" strokeLinecap="round" strokeDasharray={`${(step - 1) * 10} 200`} />}
            {SPOTS.map(([cx, cy], i) => {
              const done = i < step;
              const gift = mine.badges.some((b) => b.need === i + 1);
              return (
                <g key={i}>
                  <circle cx={cx} cy={cy} r={gift ? 22 : 16} strokeWidth="3" fill={done ? '#FFC53D' : '#1d5849'} stroke={done ? '#FFE9AE' : gift ? '#FFD873' : '#3f8a72'} strokeDasharray={gift && !done ? '5 4' : undefined} />
                  <text x={cx} y={cy + 5} textAnchor="middle" fontSize="15" fontWeight="800" fill={done ? '#4a3000' : '#A9CDBD'}>{i + 1}</text>
                </g>
              );
            })}
          </svg>
          <Mascot ref={walker} className="pointer-events-none absolute w-[29%] -translate-x-1/2 translate-y-[-90%]" style={{ left: `${x / 4}%`, top: `${y / 3.3}%` }} />
        </div>
        <div className="relative md:self-start">
          <p className="mb-1.5 flex justify-between gap-2.5 text-sm">
            <b>{mine.streak ? `Streak ${mine.streak} pesanan` : 'Streak belum mulai'}</b>
            <span>{mine.streak ? (left ? `Pesan lagi dalam ${left} hari` : 'Hari terakhir, pesan hari ini') : 'Pesan untuk melangkah'}</span>
          </p>
          <div className="h-3.5 overflow-hidden rounded-[9px] bg-white/15"><div className="pt-kilap h-full rounded-[9px] bg-gradient-to-r from-[#F59E0B] to-[#FFE08A]" style={{ width: `${mine.streak ? Math.max(3, (left / mine.streak_days) * 100) : 0}%` }} /></div>
        </div>
      </section>

      {mine.rewards.length > 0 && (
        <section>
          <div className="flex items-center gap-1"><h3 className="font-editorial text-xl font-bold text-[#262320]">Hadiah poin</h3><PointsHelp mine={mine} /></div>
          <p className="mb-3 text-sm text-[#6B635A]">
            Hadiah yang siap ditawarkan di keranjang saat Anda belanja. {mine.expires_at && mine.points > 0 ? `Poin Anda berlaku sampai ${day(mine.expires_at)}. Setiap pesanan baru memperpanjangnya.` : `Poin berlaku ${mine.expire_months} bulan sejak pesanan terakhir.`}
          </p>
          <ul className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            {mine.rewards.map((r) => {
              const { Icon, color } = KINDS[r.kind];
              const ready = mine.points >= r.points;
              return (
                <li key={r.id} className={`flex min-w-0 flex-col gap-2 rounded-[20px] bg-white p-3.5 ${ready ? 'shadow-[0_0_0_2px_#F5B431,0_8px_24px_#f5b43140]' : 'border border-[#EAE3D8]'}`}>
                  <span className={`grid h-[74px] place-items-center rounded-[14px] ${color}`}><Icon className="h-10 w-10" aria-hidden="true" /></span>
                  <h4 className="font-editorial text-[17px] font-semibold leading-tight text-[#262320] break-words">{r.name}</h4>
                  <p className="text-[13px] font-semibold text-[#6B635A]">{num(r.points)} poin · min. belanja {formatRupiah(minSpend(r, mine))}</p>
                  <div className="mt-auto h-2 overflow-hidden rounded-full bg-[#EFE7DA]"><div className="h-full rounded-full bg-gradient-to-r from-[#F59E0B] to-[#FFE08A]" style={{ width: `${Math.min(100, (mine.points / r.points) * 100)}%` }} /></div>
                  <p className={`grid min-h-11 place-items-center rounded-xl p-1.5 text-center text-sm font-bold ${ready ? 'bg-[#DDF1E6] text-[#0B5138]' : 'bg-[#EFE7DA] text-[#5C554D]'}`}>{ready ? 'Bisa dipakai saat checkout' : `Kurang ${num(r.points - mine.points)} poin`}</p>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <section>
        <h3 className="font-editorial text-xl font-bold text-[#262320]">Koleksi badge</h3>
        <p className="mb-3 mt-1 text-sm text-[#6B635A]">Badge yang sudah didapat tidak pernah hilang, walaupun streak putus.</p>
        <ul className="grid grid-cols-4 gap-1.5 sm:gap-3 sm:grid-cols-[repeat(4,150px)]">
          {mine.badges.map((b, i) => (
            <li key={i} className={`min-w-0 text-center text-[13px] font-bold leading-snug break-words ${b.got ? 'text-[#262320]' : 'text-[#6B635A]'}`}>
              <Badge index={i} locked={!b.got} className="mx-auto mb-1.5 w-full max-w-[108px]" />
              {b.name}
              <span className="block text-xs font-medium">{b.need === 1 ? 'Pesanan pertama' : `Streak ${b.need}`}<span className="sr-only">{b.got ? ', sudah didapat' : ', belum didapat'}</span></span>
            </li>
          ))}
        </ul>
      </section>

      {party && (
        <Popup title={party.title} button={party.badge === undefined ? 'Lanjut' : 'Simpan badge'} onClose={() => setParty(null)}>
          {party.badge === undefined ? <Mascot className="mx-auto w-[150px]" /> : <Badge index={party.badge} className="mx-auto w-[190px]" />}
          <p className="mt-2 font-editorial text-[26px] font-bold leading-tight break-words">{party.title}</p>
          <p className="mt-2 text-[#4B453F] break-words">{party.text}</p>
        </Popup>
      )}
    </div>
  );
};

/** Jumlah poin di tombol akun. */
export const PointsPill: React.FC<{ points: number }> = ({ points }) => (
  <span data-tur="akun" className="inline-flex items-center gap-1 rounded-full bg-amber-400 px-1.5 py-0.5 text-[10px] font-bold text-slate-950 tabular-nums">
    <Coins className="h-3 w-3" aria-hidden="true" />{num(points)}<span className="sr-only"> poin</span>
  </span>
);
