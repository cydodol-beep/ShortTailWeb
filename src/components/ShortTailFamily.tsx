import React, { useEffect, useRef, useState } from 'react';
import { loadMine, loadPets, slot, visit, type FamilyPet } from '../lib/petPark/familyPets';
import { moodAt, petsFor } from '../lib/petPark/mood';
import type { PetPark } from '../lib/petPark/scene';
import { FamilyPhotos } from './FamilyPhotos';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';

const MIN_PETS = 4;
const REMOVE_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon foto anabul saya tidak ditampilkan di halaman depan. Nama anabul: ')}`;
const BUTTON = 'min-h-11 px-3 sm:px-4 rounded-full bg-white border border-[#E5DDD2] text-xs font-semibold text-[#262320] hover:border-emerald-600 hover:text-emerald-700 disabled:opacity-50 transition-colors cursor-pointer';

// Taman hanya dibuat sekali per kunjungan. Saat pelanggan mencari produk ia dilepas dari halaman, berhenti sendiri, lalu dipasang lagi.
const stage = { el: null as HTMLDivElement | null, park: null as PetPark | null, from: 0, count: 0, passing: 0, mine: [] as FamilyPet[], few: false, running: true, photosOnly: null as boolean | null };
// Taman hidup lebih lama daripada komponennya, jadi ia selalu memanggil yang sedang terpasang.
let latest: { say: (text: string) => void; running: (on: boolean) => void; slow: () => void; failed: () => void };
/** Diperiksa sebelum mengunduh apa pun. */
function canShowPark() {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

/** Separuhnya bila perangkat kewalahan. */
const wanted = () => petsFor(stage.el!.clientWidth) / (stage.few ? 2 : 1);

/** Bagian paling atas toko: anabul pelanggan yang memakai tag QR berjalan di halaman rumah. Tidak tampil bila anabulnya kurang dari empat. */
export const ShortTailFamily: React.FC<{ ready: boolean; owner?: string }> = ({ ready, owner }) => {
  const box = useRef<HTMLDivElement>(null);
  const [photosOnly, setPhotosOnly] = useState(() => (stage.photosOnly ??= !canShowPark()));
  const [failed, setFailed] = useState(false);
  const [running, setRunning] = useState(stage.running);
  const [active, setActive] = useState(Boolean(stage.park));
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [mood] = useState(() => moodAt(new Date()));

  const show = async (from: number, count: number) => {
    setBusy(true);
    try {
      // Semua anabul sendiri tampil, di dalam jumlah yang sama supaya bebannya tidak bertambah. Paling sedikit satu anabul lain tetap lewat.
      const passing = Math.max(1, count - stage.mine.length);
      const pets: FamilyPet[] = [];
      let used = 0;
      // Anabul sendiri yang kebetulan mendapat giliran dilewati, diganti yang berikutnya.
      do {
        const count = passing - pets.length;
        await loadPets(from + used, count);
        if (visit.total! < MIN_PETS) return setFailed(true);
        for (let i = 0; i < count && used < visit.total!; i++) {
          const pet = visit.pets.get(slot(from + used++))!;
          if (!stage.mine.some((own) => own.name === pet.name && own.photo === pet.photo)) pets.push(pet);
        }
      } while (pets.length < passing && used < visit.total!);
      await stage.park!.show(pets, stage.mine);
      Object.assign(stage, { from: slot(from), count, passing: used });
      return pets;
    } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!ready || photosOnly) return;
    let gone = false;
    stage.el ??= Object.assign(document.createElement('div'), { className: 'absolute inset-0' });
    box.current!.append(stage.el);
    const el = stage.el;
    const start = async () => {
      const count = wanted();
      try {
        await loadPets(stage.from, count);
        if (gone) return;
        if (visit.total! < MIN_PETS) return setFailed(true);
        const { createPark } = await import('../lib/petPark/scene');
        if (gone) return;
        stage.park ??= createPark(el, {
          say: (text) => latest.say(text),
          running: (on) => { stage.running = on; latest.running(on); },
          slow: () => { stage.few = true; latest.slow(); },
          failed: () => { stage.photosOnly = true; latest.failed(); },
        });
        if (stage.count !== count) await show(stage.from, count);
        setActive(true);
      } catch (error) {
        console.warn('Taman 3D tidak bisa dimuat:', error);
        if (gone) return;
        if (visit.total === null) return setFailed(true);
        stage.photosOnly = true;
        setPhotosOnly(true);
      }
    };
    const refit = () => { if (stage.count && el.clientWidth && wanted() !== stage.count) show(stage.from, wanted()).catch(() => {}); };
    latest = { say: setSaid, running: setRunning, slow: refit, failed: () => setPhotosOnly(true) };
    start();
    const watch = new ResizeObserver(refit);
    watch.observe(el);
    return () => { gone = true; watch.disconnect(); el.remove(); };
  }, [ready, photosOnly]);

  useEffect(() => {
    if (!active) return;
    let gone = false;
    loadMine(owner).then((mine) => {
      if (gone || mine === stage.mine || !(mine.length || stage.mine.length)) return;
      stage.mine = mine;
      return show(stage.from, stage.count);
    }).catch((error) => console.warn('Anabul Anda belum bisa ditampilkan di taman:', error));
    return () => { gone = true; };
  }, [active, owner]);

  if (failed) return null;
  const next = async () => {
    const pets = await show(stage.from + stage.passing, stage.count).catch((error) => { console.warn('Anabul berikutnya belum bisa dimuat:', error); });
    setSaid(pets ? `Sekarang: ${pets.map((p) => p.name).join(', ')}` : 'Anabul berikutnya belum bisa dimuat. Coba lagi.');
  };

  return (
    <section aria-label="Keluarga ShortTail" className={photosOnly ? '' : 'relative -mt-6 sm:-mt-8'}>
      <div className={photosOnly ? 'mb-3' : 'absolute z-10 top-3 sm:top-5 left-0 max-w-full px-4 py-2.5 sm:px-5 sm:py-3 rounded-2xl border border-white/80 bg-white/70 shadow-lg backdrop-blur-md pointer-events-none'}>
        <h2 className="font-editorial text-2xl sm:text-3xl font-semibold text-[#262320] tracking-tight leading-snug">Keluarga ShortTail</h2>
        <p className={`text-sm mt-0.5 ${photosOnly ? 'text-[#6B635A]' : 'text-[#3D3731]'}`}>Mereka sudah jadi keluarga. Anabulmu kapan menyusul?</p>
      </div>
      {photosOnly ? <FamilyPhotos onFail={() => setFailed(true)} /> : (
        <div ref={box} className="relative isolate mx-[calc(50%-50vw)] h-[498px] sm:h-[calc(clamp(350px,26vw,500px)+208px)] overflow-hidden select-none touch-manipulation cursor-pointer">
          <picture>
            <source media="(min-width: 640px)" srcSet={`/taman/${mood}-lebar.webp`} />
            <img src={`/taman/${mood}-hp.webp`} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
          </picture>
          <div data-pudar aria-hidden="true" className="absolute inset-x-0 bottom-0 z-[1] h-[124px] pointer-events-none bg-[linear-gradient(to_bottom,rgb(251_249_246/0),rgb(251_249_246/.12)_20%,rgb(251_249_246/.42)_42%,rgb(251_249_246/.76)_62%,rgb(251_249_246/.95)_80%,rgb(251_249_246))]" />
        </div>
      )}
      <div className={`flex flex-col sm:flex-row sm:items-center sm:justify-between gap-x-6 gap-y-2 ${photosOnly ? 'mt-3' : 'relative -mt-[72px]'}`}>
        {!photosOnly && (
          <div className="flex flex-wrap gap-2">
            {!(active && visit.total! <= stage.passing) && <button type="button" disabled={!active || busy} onClick={next} className={BUTTON}>Urutan Nama Berikutnya</button>}
            <button type="button" disabled={!active} onClick={() => stage.park!.drop()} className={BUTTON}>Lempar bola</button>
            <button type="button" disabled={!active} onClick={() => stage.park!.toggle()} className={BUTTON}>{running ? 'Jeda' : 'Jalankan'}</button>
          </div>
        )}
        <p className="text-[11px] leading-relaxed text-[#4F4840]">
          Pemilik boleh kapan saja menolak foto anabulnya untuk tampil di sini.{' '}
          <a href={REMOVE_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-emerald-800 underline">Hubungi admin</a>
        </p>
      </div>
      <p role="status" className="sr-only">{said}</p>
    </section>
  );
};
