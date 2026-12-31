import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import type { Category } from '../types';
import { loadMine, loadPets, MIN_PETS, slot, visit, type FamilyPet } from '../lib/petPark/familyPets';
import { isDay, petsFor } from '../lib/petPark/mood';
import { ROOMS, type RoomId } from '../lib/petPark/rooms';
import type { PetPark } from '../lib/petPark/scene';
import { FamilyPhotos } from './FamilyPhotos';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';

const FRAMES = 12; // bingkai di Dinding Foto
const REMOVE_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon foto anabul saya tidak ditampilkan di halaman depan. Nama anabul: ')}`;
// Seukuran tombol kategori di Navbar.
const BUTTON = 'h-10 px-2.5 rounded-xl bg-white border border-[#E5DDD2] text-xs font-semibold whitespace-nowrap text-[#262320] hover:bg-[#EDE6DC] disabled:opacity-50 transition-colors cursor-pointer';

// Denah hanya dibuat sekali per kunjungan. Saat pelanggan mencari produk ia dilepas dari halaman, berhenti sendiri, lalu dipasang lagi.
const stage = { el: null as HTMLDivElement | null, park: null as PetPark | null, making: null as Promise<PetPark> | null, from: 0, count: 0, passing: 0, wall: null as number | null, mine: [] as FamilyPet[], few: false, photosOnly: null as boolean | null, room: 'denah' as RoomId, day: isDay(new Date()), lamp: true };
// Denah hidup lebih lama daripada komponennya, jadi ia selalu memanggil yang sedang terpasang.
let latest: { say: (text: string) => void; room: (id: RoomId) => void; slow: () => void; failed: () => void };
/** Diperiksa sebelum mengunduh apa pun. */
function canShowPark() {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

/** Dari lebar halaman, bukan lebar denah: membuka panel produk tidak mengganti anabulnya. Separuhnya bila perangkat kewalahan. */
const wanted = () => petsFor((stage.el!.parentElement ?? stage.el!).clientWidth) / (stage.few ? 2 : 1);

interface Props { ready: boolean; logo: string | null; footer: React.ReactNode; owner?: string; categories: Category[]; onCatalog: (id: string | null) => void; onHelp: () => void; onCart: () => void }

/** Bagian paling atas toko: denah petshop 3D. Anabul pelanggan yang memakai tag QR berjalan di rumputnya; bila kurang dari empat, rumputnya kosong. */
export const ShortTailFamily: React.FC<Props> = ({ ready, logo, footer, owner, categories, onCatalog, onHelp, onCart }) => {
  const box = useRef<HTMLDivElement>(null);
  const [photosOnly, setPhotosOnly] = useState(() => (stage.photosOnly ??= !canShowPark()));
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(Boolean(stage.park));
  const [filled, setFilled] = useState(stage.count > 0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [room, setRoom] = useState(stage.room);
  const [day, setDay] = useState(stage.day);
  const [lamp, setLamp] = useState(stage.lamp);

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
        if (visit.total! < MIN_PETS) return;
        for (let i = 0; i < count && used < visit.total!; i++) {
          const pet = visit.pets.get(slot(from + used++))!;
          if (!stage.mine.some((own) => own.name === pet.name && own.photo === pet.photo)) pets.push(pet);
        }
      } while (pets.length < passing && used < visit.total!);
      await stage.park!.show(pets, stage.mine);
      Object.assign(stage, { from: slot(from), count, passing: used });
      setFilled(true);
      if (stage.room === 'foto' && stage.wall === null) hang(stage.from); // ruangannya dibuka sebelum daftarnya selesai dimuat
      return pets;
    } finally { setBusy(false); }
  };

  const hang = async (from: number) => {
    setBusy(true);
    try {
      await loadPets(from, FRAMES);
      const pets = Array.from({ length: Math.min(FRAMES, visit.total!) }, (_, i) => visit.pets.get(slot(from + i))!);
      await stage.park!.hang(pets);
      stage.wall = slot(from);
      setSaid(`Di dinding: ${pets.map((p) => p.name).join(', ')}`);
    } catch (error) {
      console.warn('Foto dinding belum bisa dimuat:', error);
      setSaid('Foto belum bisa dimuat. Coba lagi.');
    } finally { setBusy(false); }
  };

  const enter = (id: RoomId) => {
    stage.room = id;
    setRoom(id);
    stage.park!.go(id);
    // Foto dinding baru diminta saat ruangannya dibuka, supaya kuota pengunjung tidak terbuang.
    if (id === 'foto' && stage.wall === null && stage.count) hang(stage.from);
  };

  useEffect(() => {
    if (!ready || photosOnly) return;
    let gone = false;
    stage.el ??= Object.assign(document.createElement('div'), { className: 'absolute inset-y-0 left-0 right-[var(--panel,0px)] touch-pan-y cursor-grab' });
    stage.el.dataset.mood ??= stage.day ? 'siang' : 'malam';
    box.current!.append(stage.el);
    const el = stage.el;
    const start = async () => {
      const count = wanted();
      const pets = loadPets(stage.from, count).then(() => true, (error) => { console.warn('Anabul belum bisa dimuat:', error); return false; });
      try {
        stage.making ??= import('../lib/petPark/scene').then(({ createPark }) => createPark(el, {
          say: (text) => latest.say(text),
          room: (id) => latest.room(id),
          slow: () => { stage.few = true; latest.slow(); },
          failed: () => { stage.photosOnly = true; latest.failed(); },
        }));
        stage.park = await stage.making;
      } catch (error) {
        console.warn('Denah 3D tidak bisa dimuat:', error);
        stage.photosOnly = true;
        if (!gone) setPhotosOnly(true);
        return;
      }
      if (gone) return;
      setActive(true);
      if (await pets && !gone && stage.count !== count) await show(stage.from, count).catch((error) => console.warn('Anabul belum bisa ditampilkan:', error));
    };
    const refit = () => { if (stage.count && el.clientWidth && wanted() !== stage.count) show(stage.from, wanted()).catch(() => {}); };
    latest = { say: setSaid, room: enter, slow: refit, failed: () => setPhotosOnly(true) };
    start();
    const watch = new ResizeObserver(refit);
    watch.observe(el);
    return () => { gone = true; watch.disconnect(); el.remove(); };
  }, [ready, photosOnly]);

  useEffect(() => { if (active && logo) stage.park!.logo(logo); }, [active, logo]);

  useEffect(() => {
    if (!filled) return;
    let gone = false;
    loadMine(owner).then((mine) => {
      if (gone || mine === stage.mine || !(mine.length || stage.mine.length)) return;
      stage.mine = mine;
      return show(stage.from, stage.count);
    }).catch((error) => console.warn('Anabul Anda belum bisa ditampilkan di denah:', error));
    return () => { gone = true; };
  }, [filled, owner]);

  const next = async () => {
    if (room === 'foto') return hang((stage.wall ?? stage.from - FRAMES) + FRAMES);
    const pets = await show(stage.from + stage.passing, stage.count).catch((error) => { console.warn('Anabul berikutnya belum bisa dimuat:', error); });
    setSaid(pets ? `Sekarang: ${pets.map((p) => p.name).join(', ')}` : 'Anabul berikutnya belum bisa dimuat. Coba lagi.');
  };
  const home = photosOnly || room === 'denah';
  const here = ROOMS.find((r) => r.id === room)!;
  const shelves = (here.categories ?? []).flatMap((name) => categories.find((c) => c.name.trim().toLowerCase() === name.toLowerCase()) ?? []);
  const more = filled && (room === 'main' ? visit.total! > stage.passing : room === 'foto' && visit.total! > FRAMES);
  const light = (nextDay: boolean, nextLamp: boolean) => { Object.assign(stage, { day: nextDay, lamp: nextLamp }); setDay(nextDay); setLamp(nextLamp); stage.park!.mood(nextDay, nextLamp); };
  return (
    <section aria-label="Keluarga ShortTail" className="flex-1 flex flex-col">
      <div ref={box} className="relative isolate flex-1 min-h-[440px] overflow-hidden select-none bg-[#4B525F]">
        <picture>
          <source media="(min-width: 640px)" srcSet={`/taman/${day ? 'siang' : 'malam'}-lebar.webp`} />
          <img src={`/taman/${day ? 'siang' : 'malam'}-hp.webp`} alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
        </picture>
        <div className="absolute z-10 inset-x-0 top-3 sm:top-5 px-3 sm:px-5 pointer-events-none">
          <div className="w-fit max-w-full sm:max-w-[330px] px-4 py-2.5 sm:px-5 sm:py-3 [@media(max-height:700px)]:py-2 rounded-2xl border border-white/80 bg-white/75 shadow-lg backdrop-blur-md">
            <h2 className="font-editorial text-2xl sm:text-3xl [@media(max-height:700px)]:text-xl font-semibold text-[#262320] tracking-tight leading-snug">{home ? 'Keluarga ShortTail' : here.name}</h2>
            <p className={`text-sm mt-0.5 text-[#3D3731] ${home ? '[@media(max-height:700px)]:hidden' : ''}`}>{photosOnly ? ROOMS.find((r) => r.id === 'main')!.text : here.text}</p>
            <div className="flex flex-wrap gap-2 mt-2.5 pointer-events-auto empty:hidden">
              {home && <button type="button" onClick={() => onCatalog(null)} aria-label="Lihat semua produk" className={`h-10 px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold cursor-pointer ${FOCUS}`}>Lihat semua produk</button>}
              {shelves.map((c) => <button key={c.id} type="button" onClick={() => onCatalog(c.id)} className={BUTTON}>{c.name}</button>)}
              {more && <button type="button" disabled={busy} aria-busy={busy} onClick={next} className={BUTTON}>Urutan Nama Berikutnya</button>}
              {room === 'main' && filled && <button type="button" onClick={() => stage.park!.drop()} className={BUTTON}>Lempar bola</button>}
              {room === 'kasir' && <button type="button" onClick={onHelp} className={BUTTON}>Tanya WA</button>}
              {room === 'kasir' && <button type="button" onClick={onCart} className={BUTTON}>Keranjang</button>}
            </div>
          </div>
        </div>
        {/* --panel: lebar panel produk di App; --sudut: tempat tombol mengambang di kanan bawah. Supaya tidak saling menutupi. */}
        <div className="absolute z-10 left-0 right-[var(--panel,0px)] bottom-2 sm:bottom-3 pl-3 pr-3 sm:pl-5 sm:pr-[var(--sudut,1.25rem)] flex flex-col items-start gap-2 pointer-events-none">
          {photosOnly ? !failed && <div className="w-full px-4 sm:px-6 py-3 rounded-2xl overflow-x-clip bg-white/90 shadow-md pointer-events-auto"><FamilyPhotos onFail={() => setFailed(true)} /></div> : <>
          <div className="flex gap-2 pointer-events-auto">
            {([['Lampu', lamp, () => light(day, !lamp)], ['Siang', day, () => light(!day, lamp)]] as const).map(([name, isOn, flip]) => (
              <button key={name} type="button" role="switch" aria-checked={isOn} disabled={!active} onClick={flip} className={`relative w-[96px] h-10 rounded-full text-xs font-bold shadow-md transition-colors cursor-pointer disabled:opacity-50 ${FOCUS} ${isOn ? 'bg-emerald-700 text-white' : 'bg-[#E3DCD1] text-[#3D3731]'}`}>
                <span data-tulisan className={`absolute top-0 left-3 leading-10 transition-transform duration-250 motion-reduce:transition-none ${isOn ? '' : 'translate-x-[31px]'}`}>{name}</span>
                <span data-bola aria-hidden="true" className={`absolute left-1 top-1 w-8 h-8 rounded-full bg-white shadow transition-transform duration-250 motion-reduce:transition-none ${isOn ? 'translate-x-14' : ''}`} />
              </button>
            ))}
          </div>
          <MotionConfig reducedMotion="user">
          {/* Semua nama ruangan selalu terlihat: bila tidak muat sebaris, turun ke baris berikutnya. Di dalam ruangan menunya mengecil ke kiri bawah. */}
          <motion.nav layoutRoot aria-label="Pilih ruangan" className={`flex flex-wrap gap-0.5 w-fit max-w-full p-1 rounded-[24px] bg-white/95 shadow-md pointer-events-auto ${home ? 'justify-center self-center xl:relative xl:left-[calc(var(--sudut,1.25rem)/2-10px)]' : ''}`}>
            {ROOMS.map((r) => (
              <button key={r.id} type="button" disabled={!active} aria-current={r.id === room} onClick={() => enter(r.id)} className={`relative px-1.5 min-[390px]:px-2 rounded-full ${home ? 'h-10 sm:px-3.5 text-[clamp(9px,2.75vw,11px)] sm:text-[13px]' : 'h-9 sm:h-8 sm:px-2.5 text-[clamp(9px,2.6vw,10.5px)] sm:text-[11px]'} font-semibold whitespace-nowrap transition-colors duration-250 cursor-pointer disabled:opacity-50 ${r.id === room ? 'text-white' : 'text-[#262320] hover:bg-[#EDE6DC]'}`}>
                {r.id === room && <motion.span data-pil layoutId="pil-ruangan" layoutDependency={room} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="absolute inset-0 rounded-full bg-[#0F4A4C]" />}
                <span className="relative">{r.name}</span>
              </button>
            ))}
          </motion.nav>
          </MotionConfig>
          </>}
          {home && <div className="max-w-full flex flex-wrap items-center gap-x-3 px-3 py-0.5 rounded-xl bg-white/85 text-[11px] leading-snug text-[#3D3731] pointer-events-auto">
          <p>
            Pemilik boleh kapan saja menolak foto anabulnya untuk tampil di sini.{' '}
            <a href={REMOVE_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-emerald-800 underline">Hubungi admin</a>
          </p>
          {footer}
          </div>}
        </div>
      </div>
      <p role="status" className="sr-only">{said}</p>
    </section>
  );
};
