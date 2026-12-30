import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useReducedMotion } from 'motion/react';
import { ChevronLeft, ChevronRight, PawPrint } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';

interface FamilyPet { name: string; photo: string }

const PAGE = 9;
const MIN_PETS = 4;
const SIDE = 2; // halaman cadangan di kiri dan kanan halaman yang sedang dilihat
const SPEED = 16; // px per detik
const REMOVE_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon foto anabul saya tidak ditampilkan di halaman depan. Nama anabul: ')}`;
const ARROW = 'w-10 h-10 rounded-full bg-white border border-[#E5DDD2] text-[#262320] hover:border-emerald-600 hover:text-emerald-700 flex items-center justify-center transition-colors cursor-pointer';

// Tiap kunjungan mulai dari posisi lain. Disimpan di luar komponen supaya tidak dimuat ulang sesudah mencari produk.
const start = Math.floor(Math.random() * 1_000_000);
const visit = { total: null as number | null, page: 0, pets: new Map<number, FamilyPet>() };
/** Daftarnya melingkar: halaman berapa pun, juga negatif, selalu berisi sembilan anabul berurutan. */
const slot = (page: number, i: number) => { const n = visit.total!; return (((page * PAGE + i) % n) + n) % n; };

const PetTile: React.FC<{ pet?: FamilyPet }> = ({ pet }) => {
  const [broken, setBroken] = useState(false);
  return (
    <div role="listitem" className={`relative w-28 lg:w-auto shrink-0 aspect-square rounded-2xl overflow-hidden bg-[#EFE6D5] ${pet ? '' : 'animate-pulse'}`}>
      {pet && <>
        {broken ? <PawPrint className="w-8 h-8 absolute inset-0 m-auto text-[#9B9185]" aria-hidden="true" />
          : <img src={pet.photo} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(true)} className="w-full h-full object-cover" />}
        <p translate="no" title={pet.name} className="absolute inset-x-0 bottom-0 px-2 pt-6 pb-1.5 truncate text-center text-xs font-semibold text-white bg-gradient-to-t from-black/80 to-transparent">
          {pet.name}
        </p>
      </>}
    </div>
  );
};

/** Foto anabul pelanggan yang memakai tag QR. Tidak tampil bila gagal dimuat atau anabulnya masih kurang dari empat. */
export const ShortTailFamily: React.FC = () => {
  const [page, setPage] = useState(visit.page); // halaman di tengah
  const [, redraw] = useState(0);
  const [failed, setFailed] = useState(false);
  const still = useReducedMotion();
  const section = useRef<HTMLElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const loading = useRef(false);
  const retryAt = useRef(0);
  const hover = useRef(false);
  const focus = useRef(false);
  const touch = useRef(false);
  const glide = useRef(0); // sisa jarak dari tombol panah
  const { total } = visit;
  const loops = total !== null && total > PAGE;

  const load = async (wanted: number) => {
    if (loading.current || performance.now() < retryAt.current) return;
    if (visit.total !== null && Array.from({ length: PAGE }, (_, i) => slot(wanted, i)).every((n) => visit.pets.has(n))) return;
    loading.current = true;
    const from = visit.total === null ? 0 : slot(wanted, 0);
    const { data, error } = await supabase.rpc('pet_wall', { p_start: start + from, p_limit: PAGE }, { get: true }).abortSignal(AbortSignal.timeout(15_000));
    loading.current = false;
    if (error) { console.warn('Keluarga ShortTail belum bisa dimuat:', error.message); retryAt.current = performance.now() + 15_000; setFailed(true); return; }
    const rows = data as (FamilyPet & { total: number })[];
    // Jumlah dipegang dari permintaan pertama, supaya urutannya tetap walau admin sedang mengubah daftarnya.
    visit.total ??= rows[0]?.total ?? 0;
    rows.forEach((pet, i) => visit.pets.set((from + i) % visit.total!, pet));
    redraw((n) => n + 1);
  };
  useEffect(() => { if (visit.total === null) load(0); }, []);

  useEffect(() => {
    const el = track.current;
    if (!loops || !el) return;
    let frame = 0, last = 0, width = 0, x = 0, userAt = -Infinity;
    const step = (now: number) => {
      frame = requestAnimationFrame(step);
      const dt = Math.min(now - last, 100) / 1000;
      last = now;
      const [a, b] = el.children as unknown as HTMLElement[];
      const w = b.offsetLeft - a.offsetLeft;
      if (w !== width) { x = width ? (x / width) * w : SIDE * w; width = w; el.scrollLeft = x; }
      else if (Math.abs(el.scrollLeft - x) > 1.5) { x = el.scrollLeft; userAt = now; glide.current = 0; } // digeser pengunjung

      let move = 0;
      if (glide.current) {
        const rest = Math.abs(glide.current);
        move = still ? glide.current : Math.sign(glide.current) * Math.min(rest, Math.max(rest * 7, 80) * dt);
        glide.current -= move;
      } else if (!still && !hover.current && !focus.current && !touch.current && now - userAt > 1500) move = SPEED * dt;
      x += move;

      // Halaman yang lewat dipindah ke ujung lain. Menunggu geseran jari selesai supaya tidak memutusnya.
      const shift = !touch.current && now - userAt > 150 ? Math.floor((x + 0.5) / w) - SIDE : 0;
      if (shift) { x -= shift * w; visit.page += shift; flushSync(() => setPage(visit.page)); }
      if (move || shift) el.scrollLeft = x;

      const lastSeen = Math.floor((x + el.clientWidth * 2) / w);
      for (let i = Math.floor((x + 0.5) / w); i <= lastSeen; i++) load(visit.page - SIDE + i);
    };
    // Hanya jalan saat terlihat, supaya foto tidak terus diunduh di luar layar.
    const watch = new IntersectionObserver(([entry]) => {
      cancelAnimationFrame(frame);
      if (entry.isIntersecting) { last = performance.now(); frame = requestAnimationFrame(step); }
    });
    watch.observe(section.current!);
    return () => { watch.disconnect(); cancelAnimationFrame(frame); };
  }, [loops, still]);

  if (total === null ? failed : total < MIN_PETS) return null;
  const turn = (way: 1 | -1) => {
    const el = track.current!;
    const [a, b] = el.children as unknown as HTMLElement[];
    const w = b.offsetLeft - a.offsetLeft, over = (el.scrollLeft + glide.current) % w;
    // Selalu berhenti tepat di awal halaman.
    glide.current += way > 0 ? w - (over > w - 2 ? over - w : over) : -(over < 2 ? over + w : over);
  };
  const pages = !loops ? [0] : Array.from({ length: SIDE * 2 + 1 }, (_, i) => page - SIDE + i);

  return (
    <section ref={section} aria-label="Keluarga ShortTail" className="lg:w-[340px] shrink-0 min-w-0 lg:self-center lg:bg-white lg:border lg:border-[#EAE3D8] lg:rounded-3xl lg:p-4"
      onPointerEnter={(e) => { hover.current = e.pointerType === 'mouse'; }} onPointerLeave={() => { hover.current = false; }}
      onFocus={(e) => { focus.current = e.target.matches(':focus-visible'); }} onBlur={() => { focus.current = false; }}
      onTouchStart={() => { touch.current = true; }} onTouchEnd={() => { touch.current = false; }} onTouchCancel={() => { touch.current = false; }}>
      <div className="flex items-center justify-between gap-3 lg:min-h-10">
        <h3 className="font-editorial text-xl font-semibold text-[#262320] tracking-tight leading-snug">Keluarga ShortTail</h3>
        {loops && (
          <div className="hidden lg:flex gap-2 shrink-0">
            <button type="button" aria-label="Foto sebelumnya" onClick={() => turn(-1)} className={ARROW}><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" aria-label="Foto berikutnya" onClick={() => turn(1)} className={ARROW}><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
      </div>
      <p className="text-xs text-[#6B635A] mt-0.5 mb-3">Mereka sudah jadi keluarga. Anabulmu kapan menyusul?</p>
      <div ref={track} role="list" aria-label="Foto anabul" aria-busy={total === null} tabIndex={0}
        className="relative flex gap-2 overflow-x-auto scrollbar-none max-lg:-mx-4 max-lg:sm:-mx-6 lg:rounded-2xl">
        {pages.map((p) => (
          <div key={p} role="none" className={`flex gap-2 shrink-0 lg:grid lg:grid-cols-3 lg:w-full lg:content-start ${loops ? '' : 'max-lg:px-4 max-lg:sm:px-6'}`}>
            {Array.from({ length: total === null ? PAGE : Math.min(PAGE, total) }, (_, i) => {
              const pet = total === null ? undefined : visit.pets.get(slot(p, i));
              return <PetTile key={i} pet={pet} />;
            })}
          </div>
        ))}
      </div>
      <p className="text-[11px] leading-relaxed text-[#6B635A] mt-3">
        Pemilik boleh kapan saja menolak foto anabulnya untuk tampil di sini.{' '}
        <a href={REMOVE_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-emerald-800 underline">Hubungi admin</a>
      </p>
    </section>
  );
};
