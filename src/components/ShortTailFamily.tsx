import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, PawPrint } from 'lucide-react';
import { supabase } from '../lib/supabase';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';

interface FamilyPet { name: string; photo: string }
interface Visit { pets: FamilyPet[]; total: number | null }

const PAGE = 9;
const MIN_PETS = 4;
const REMOVE_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon foto anabul saya tidak ditampilkan di halaman depan. Nama anabul: ')}`;
const ARROW = 'w-10 h-10 rounded-full bg-white border border-[#E5DDD2] text-[#262320] hover:border-emerald-600 hover:text-emerald-700 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-default';

// Tiap kunjungan mulai dari posisi lain. Disimpan di luar komponen supaya tidak dimuat ulang sesudah mencari produk.
const start = Math.floor(Math.random() * 1_000_000);
let visit: Visit = { pets: [], total: null };

const PetTile: React.FC<{ pet: FamilyPet }> = ({ pet }) => {
  const [broken, setBroken] = useState(false);
  return (
    <div role="listitem" className="relative w-28 lg:w-auto shrink-0 aspect-square rounded-2xl overflow-hidden bg-[#EFE6D5]">
      {broken ? <PawPrint className="w-8 h-8 absolute inset-0 m-auto text-[#9B9185]" aria-hidden="true" />
        : <img src={pet.photo} alt="" loading="lazy" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(true)} className="w-full h-full object-cover" />}
      <p translate="no" title={pet.name} className="absolute inset-x-0 bottom-0 px-2 pt-6 pb-1.5 truncate text-center text-xs font-semibold text-white bg-gradient-to-t from-black/80 to-transparent">
        {pet.name}
      </p>
    </div>
  );
};

/** Foto anabul pelanggan yang memakai tag QR. Tidak tampil bila gagal dimuat atau anabulnya masih kurang dari empat. */
export const ShortTailFamily: React.FC = () => {
  const [{ pets, total }, setVisit] = useState(visit);
  const [failed, setFailed] = useState(false);
  const [edge, setEdge] = useState({ first: true, last: false });
  const track = useRef<HTMLDivElement>(null);
  const loading = useRef(false);

  const loadMore = async () => {
    const from = visit.pets.length;
    if (loading.current || (visit.total !== null && from >= visit.total)) return;
    loading.current = true;
    const { data, error } = await supabase
      .rpc('pet_wall', { p_start: start + from, p_limit: visit.total === null ? PAGE : Math.min(PAGE, visit.total - from) }, { get: true })
      .abortSignal(AbortSignal.timeout(15_000));
    loading.current = false;
    if (error) { console.warn('Keluarga ShortTail belum bisa dimuat:', error.message); setFailed(true); return; }
    const rows = data as (FamilyPet & { total: number })[];
    // Jumlah dipegang dari permintaan pertama, supaya anabul tidak terulang saat admin mengubah daftarnya.
    if (visit.pets.length === from) visit = { pets: [...visit.pets, ...rows], total: rows.length ? visit.total ?? rows[0].total : from };
    setVisit(visit);
  };

  // Selalu menyiapkan satu layar berikutnya.
  const check = () => {
    const el = track.current;
    if (!el) return;
    const rest = el.scrollWidth - el.scrollLeft - el.clientWidth;
    setEdge({ first: el.scrollLeft < 2, last: rest < 2 });
    if (visit.total === null || rest < el.clientWidth - 2) loadMore();
  };
  useEffect(check, [pets]);

  if (total === null ? failed : total < MIN_PETS) return null;
  const turn = (way: 1 | -1) => track.current?.scrollBy({ left: way * (track.current.clientWidth + 8) });

  return (
    <section aria-label="Keluarga ShortTail" className="lg:w-[340px] shrink-0 min-w-0 lg:self-center lg:bg-white lg:border lg:border-[#EAE3D8] lg:rounded-3xl lg:p-4">
      <div className="flex items-center justify-between gap-3 lg:min-h-10">
        <h3 className="font-editorial text-xl font-semibold text-[#262320] tracking-tight leading-snug">Keluarga ShortTail</h3>
        {(total ?? 0) > PAGE && (
          <div className="hidden lg:flex gap-2 shrink-0">
            <button type="button" aria-label="Foto sebelumnya" disabled={edge.first} onClick={() => turn(-1)} className={ARROW}><ChevronLeft className="w-4 h-4" /></button>
            <button type="button" aria-label="Foto berikutnya" disabled={edge.last && pets.length >= (total ?? 0)} onClick={() => turn(1)} className={ARROW}><ChevronRight className="w-4 h-4" /></button>
          </div>
        )}
      </div>
      <p className="text-xs text-[#6B635A] mt-0.5 mb-3">Mereka sudah jadi keluarga. Anabulmu kapan menyusul?</p>
      <div ref={track} role="list" aria-label="Foto anabul" aria-busy={total === null} tabIndex={0} onScroll={check}
        className="flex gap-2 overflow-x-auto scrollbar-none max-lg:-mx-4 max-lg:px-4 max-lg:sm:-mx-6 max-lg:sm:px-6 lg:snap-x lg:snap-mandatory motion-safe:scroll-smooth rounded-2xl">
        {total === null
          ? <div role="none" className="contents lg:grid lg:grid-cols-3 lg:gap-2 lg:w-full lg:shrink-0">
              {Array.from({ length: PAGE }, (_, i) => <div key={i} className="w-28 lg:w-auto shrink-0 aspect-square rounded-2xl bg-[#EFE9DF] animate-pulse" />)}
            </div>
          : Array.from({ length: Math.ceil(pets.length / PAGE) }, (_, page) => (
            <div key={page} role="none" className="contents lg:grid lg:grid-cols-3 lg:gap-2 lg:w-full lg:shrink-0 lg:snap-start lg:content-start">
              {pets.slice(page * PAGE, (page + 1) * PAGE).map((pet, i) => <PetTile key={i} pet={pet} />)}
            </div>
          ))}
      </div>
      <p className="text-[11px] leading-relaxed text-[#6B635A] mt-3">
        Pemilik boleh kapan saja menolak atau mencabut foto anabulnya dari sini.{' '}
        <a href={REMOVE_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-emerald-800 underline">Hubungi admin</a>
      </p>
    </section>
  );
};
