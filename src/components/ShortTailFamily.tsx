import React, { useEffect, useRef, useState } from 'react';
import { motion, MotionConfig } from 'motion/react';
import { Lightbulb, Minus, Plus, RotateCw } from 'lucide-react';
import type { Category, Product } from '../types';
import { forSection, sectionOf, shownCategories, type PetSection } from '../lib/petSections';
import { loadMine, loadPets, loadRoom, MIN_PETS, roomOf, roomTotal, share, slot, visit, type FamilyPet, type Room3 } from '../lib/petPark/familyPets';
import { petsFor } from '../lib/petPark/mood';
import { openTack, ROOMS, type RoomId } from '../lib/petPark/rooms';
import type { PetPark } from '../lib/petPark/scene';
import { FamilyPhotos } from './FamilyPhotos';
import { ADMIN_WA_NUMBER } from './WhatsAppChatModal';

const FRAMES = 15; // bingkai di Dinding Foto
const REMOVE_URL = `https://wa.me/${ADMIN_WA_NUMBER}?text=${encodeURIComponent('Halo admin ShortTail, mohon foto anabul saya tidak ditampilkan di halaman depan. Nama anabul: ')}`;
// Seukuran tombol kategori di Navbar.
const BUTTON = 'h-10 px-2.5 rounded-xl bg-white border border-[#E5DDD2] text-xs font-semibold whitespace-nowrap text-[#262320] hover:bg-[#EDE6DC] disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer';

// Denah hanya dibuat sekali per kunjungan. Saat pelanggan mencari produk ia dilepas dari halaman, berhenti sendiri, lalu dipasang lagi.
const KINDS: Room3[] = ['dog', 'cat', 'horse'], PETS: Partial<Record<RoomId, Room3>> = { anjing: 'dog', kucing: 'cat', kuda: 'horse' };
const stage = { el: null as HTMLDivElement | null, park: null as PetPark | null, making: null as Promise<PetPark> | null, from: { dog: 0, cat: 0, horse: 0 }, passing: { dog: 0, cat: 0, horse: 0 }, count: 0, turn: 0, wall: null as number | null, mine: [] as FamilyPet[], few: false, photosOnly: null as boolean | null, room: 'denah' as RoomId, lamp: true, hint: true };
// Denah hidup lebih lama daripada komponennya, jadi ia selalu memanggil yang sedang terpasang.
let latest: { say: (text: string) => void; room: (id: RoomId) => void; touched: () => void; slow: () => void; failed: () => void };
/** Diperiksa sebelum mengunduh apa pun. */
function canShowPark() {
  if ((navigator as { connection?: { saveData?: boolean } }).connection?.saveData) return false;
  const gl = document.createElement('canvas').getContext('webgl2');
  gl?.getExtension('WEBGL_lose_context')?.loseContext();
  return Boolean(gl);
}

const STORE = 'Toko online camilan, perlengkapan, dan tag nama untuk anabul.';
const FOCUS = 'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600';

/** Dari lebar halaman, bukan lebar denah: membuka panel produk tidak mengganti anabulnya. Separuhnya bila perangkat kewalahan. */
const wanted = () => petsFor((stage.el!.parentElement ?? stage.el!).clientWidth) / (stage.few ? 2 : 1);

interface Props { ready: boolean; logo: string | null; footer: React.ReactNode; /** Di bawah kartu judul, hanya saat seluruh denah terlihat. */ invite?: React.ReactNode; owner?: string; categories: Category[]; products: Product[]; sections: PetSection[] | null; freezer: Set<string>; onCatalog: (id: string | null, type?: string | null, cold?: boolean) => void; onHelp: () => void; onCart: () => void }

/** Bagian paling atas toko: denah 3D. Anabul pelanggan yang memakai tag QR bermain di ruangan jenisnya; bila kurang dari empat, hanya hewan penghias yang tampil. */
export const ShortTailFamily: React.FC<Props> = ({ ready, logo, footer, invite, owner, categories, products, sections, freezer, onCatalog, onHelp, onCart }) => {
  const box = useRef<HTMLDivElement>(null);
  const [photosOnly, setPhotosOnly] = useState(() => (stage.photosOnly ??= !canShowPark()));
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState(Boolean(stage.park));
  const [filled, setFilled] = useState(stage.count > 0);
  const [busy, setBusy] = useState(false);
  const [said, setSaid] = useState('');
  const [room, setRoom] = useState(stage.room);
  const [lamp, setLamp] = useState(stage.lamp);
  const [hint, setHint] = useState(stage.hint);
  const nav = useRef<HTMLDivElement>(null);

  /** Mengisi tiga ruangan hewan. Ruangan yang sedang dimasuki mendapat jatah penuh. */
  const show = async () => {
    const turn = ++stage.turn, count = wanted(), here = PETS[stage.room], quota = share(count);
    if (here) quota[here] = Math.max(quota[here], count);
    setBusy(true);
    try {
      const used = { dog: 0, cat: 0, horse: 0 };
      const load = async (room: Room3) => {
        // Semua anabul sendiri tampil, di dalam jumlah yang sama supaya bebannya tidak bertambah. Paling sedikit satu anabul lain tetap lewat.
        const passing = quota[room] && Math.max(1, quota[room] - stage.mine.filter((own) => roomOf(own) === room).length), pets: FamilyPet[] = [];
        // Anabul sendiri yang kebetulan mendapat giliran dilewati, diganti yang berikutnya.
        do {
          const got = await loadRoom(room, stage.from[room] + used[room], Math.max(1, passing - pets.length));
          if (!passing) break;
          used[room] += got.length;
          pets.push(...got.filter((pet) => !stage.mine.some((own) => own.name === pet.name && own.photo === pet.photo)));
        } while (pets.length < passing && used[room] < roomTotal(room));
        return pets.slice(0, passing);
      };
      const [dog, cat, horse] = await Promise.all(KINDS.map(load));
      if (turn !== stage.turn || KINDS.reduce((n, k) => n + roomTotal(k), 0) < MIN_PETS) return;
      await stage.park!.show({ dog, cat, horse }, stage.mine);
      Object.assign(stage, { count, passing: used });
      setFilled(true);
      if (stage.room === 'foto' && stage.wall === null) hang(0); // ruangannya dibuka sebelum daftarnya selesai dimuat
      return { dog, cat, horse };
    } finally { if (turn === stage.turn) setBusy(false); }
  };

  const hang = async (from: number) => {
    setBusy(true);
    try {
      await loadPets(from, 12); // batas sekali minta
      await loadPets(from + 12, FRAMES - 12);
      const pets = Array.from({ length: Math.min(FRAMES, visit.total!) }, (_, i) => visit.pets.get(slot(from + i))!);
      await stage.park!.hang(pets);
      stage.wall = slot(from);
      setSaid(`Di dinding: ${pets.map((p) => p.name).join(', ')}`);
    } catch (error) {
      console.warn('Foto dinding belum bisa dimuat:', error);
      setSaid('Foto belum bisa dimuat. Coba lagi.');
    } finally { setBusy(false); }
  };

  const refill = () => show().catch((error) => { console.warn('Anabul belum bisa ditampilkan:', error); });
  /** Dipanggil denah setiap kali pengunjung menuju ruangan lain, lewat menu, pintu, atau gerakan. */
  const arrive = (id: RoomId) => {
    const was = PETS[stage.room];
    stage.room = id;
    setRoom(id);
    // Foto dinding baru diminta saat ruangannya dibuka, supaya kuota pengunjung tidak terbuang.
    if (id === 'foto' && stage.wall === null && stage.count) hang(0);
    if (stage.park && PETS[id] !== was) refill();
  };
  const touched = () => { if (stage.hint) { stage.hint = false; setHint(false); } };

  useEffect(() => {
    if (!ready || photosOnly) return;
    let gone = false;
    stage.el ??= Object.assign(document.createElement('div'), { className: 'absolute inset-y-0 left-0 right-[var(--panel,0px)] touch-none cursor-grab active:cursor-grabbing' });
    box.current!.append(stage.el);
    const el = stage.el;
    const start = async () => {
      const pets = Promise.all(KINDS.map((k) => loadRoom(k, stage.from[k], Math.max(1, share(wanted())[k])))).then(() => true, (error) => { console.warn('Anabul belum bisa dimuat:', error); return false; });
      try {
        if (!stage.making) openTack(Boolean(sectionOf(sections, 'Horse')?.show_goods_room));
        stage.making ??= import('../lib/petPark/scene').then(({ createPark }) => createPark(el, {
          say: (text) => latest.say(text),
          room: (id) => latest.room(id),
          touched: () => latest.touched(),
          slow: () => { stage.few = true; latest.slow(); },
          failed: () => { stage.photosOnly = true; stage.room = 'denah'; latest.failed(); },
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
      if (await pets && !gone && stage.count !== wanted()) await refill();
    };
    const refit = () => { if (stage.count && el.clientWidth && wanted() !== stage.count) refill(); };
    latest = { say: setSaid, room: arrive, touched, slow: refit, failed: () => { setPhotosOnly(true); setRoom('denah'); } };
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
      return show();
    }).catch((error) => console.warn('Anabul Anda belum bisa ditampilkan di denah:', error));
    return () => { gone = true; };
  }, [filled, owner]);

  const here = ROOMS.find((r) => r.id === room)!, kind = PETS[room];
  const next = async () => {
    if (!kind) return hang((stage.wall ?? -FRAMES) + FRAMES);
    const before = stage.from[kind];
    stage.from[kind] += stage.passing[kind];
    const pets = await show().catch((error) => { stage.from[kind] = before; console.warn('Anabul berikutnya belum bisa dimuat:', error); });
    setSaid(pets ? `Sekarang: ${pets[kind].map((p) => p.name).join(', ')}` : 'Anabul berikutnya belum bisa dimuat. Coba lagi.');
  };
  const home = photosOnly || room === 'denah';
  const section = sectionOf(sections, here.section), soon = !sectionOf(sections, 'Horse')?.is_active;
  const stocked = shownCategories(categories, forSection(products, section?.type ?? null));
  const shelves = (here.categories ?? []).flatMap((name) => stocked.find((c) => c.name.trim().toLowerCase() === name.toLowerCase()) ?? []);
  const cold = products.some((p) => freezer.has(p.id) && !p.coming_soon), asleep = here.section === 'Horse' && soon;
  const more = filled && (kind ? roomTotal(kind) > stage.passing[kind] : room === 'foto' && visit.total! > FRAMES);
  const flip = () => { stage.lamp = !lamp; setLamp(stage.lamp); stage.park!.setLamp(stage.lamp); };
  useEffect(() => { if (active) stage.park!.soon(soon); }, [active, soon]);
  // Tombol tujuan di dalam gambar tidak boleh tertutup menu.
  useEffect(() => {
    if (!active || !nav.current) return;
    const measure = () => { if (box.current && nav.current) stage.park!.space(box.current.getBoundingClientRect().bottom - nav.current.getBoundingClientRect().top); };
    const watch = new ResizeObserver(measure);
    watch.observe(nav.current); watch.observe(box.current!);
    return () => watch.disconnect();
  }, [active, photosOnly]);
  const TOOL = `w-11 h-11 grid place-items-center rounded-full bg-white/95 text-[#262320] shadow-md cursor-pointer disabled:opacity-50 ${FOCUS}`;
  return (
    <section aria-label="Keluarga ShortTail" className="flex-1 flex flex-col">
      <div ref={box} className="relative isolate flex-1 min-h-[440px] overflow-hidden select-none bg-[#EEF0F5]">
        <picture>
          <source media="(min-width: 640px)" srcSet="/taman/denah-lebar.webp" />
          <img src="/taman/denah-hp.webp" alt="" draggable={false} className="absolute inset-0 w-full h-full object-cover" />
        </picture>
        <div className="absolute z-20 left-0 right-[var(--panel,0px)] top-3 sm:top-5 pl-3 sm:pl-5 pr-[68px] pointer-events-none">
          <div className="w-fit max-w-full sm:max-w-[330px] px-3.5 py-2 sm:px-5 sm:py-3 rounded-2xl border border-white/80 bg-white/75 shadow-lg backdrop-blur-md">
            <h2 className="font-editorial text-xl sm:text-3xl [@media(max-height:700px)]:text-xl font-semibold text-[#262320] tracking-tight leading-snug">{home ? 'Keluarga ShortTail' : here.name}</h2>
            <p className="text-xs leading-snug sm:text-sm mt-0.5 text-[#3D3731]">{photosOnly ? STORE : home ? <>{STORE} <span className="max-sm:hidden [@media(max-height:700px)]:hidden">{here.text}</span></> : asleep ? `${here.text} Produknya segera hadir.` : here.text}</p>
            {asleep && <span className="inline-block mt-1.5 px-2.5 py-0.5 rounded-lg bg-amber-700 text-[13px] font-extrabold text-white">Coming Soon</span>}
            <div className="flex flex-wrap gap-1.5 sm:gap-2 mt-1.5 sm:mt-2.5 pointer-events-auto empty:hidden">
              {home && <button type="button" onClick={() => onCatalog(null, null)} aria-label="Lihat semua produk" className={`h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[13px] sm:text-sm font-semibold cursor-pointer ${FOCUS}`}>Lihat semua produk</button>}
              {section && !here.categories && <button type="button" disabled={asleep} onClick={() => onCatalog(null, section.type)} className={BUTTON}>Lihat produk {section.label.toLowerCase()}</button>}
              {!photosOnly && shelves.map((c) => <button key={c.id} type="button" onClick={() => onCatalog(c.id, section?.type ?? null)} className={BUTTON}>{c.name}</button>)}
              {room === 'freezer' && cold && <button type="button" onClick={() => onCatalog(null, null, true)} className={BUTTON}>Lihat produk Freezer</button>}
              {kind === 'dog' && filled && <button type="button" onClick={() => stage.park!.drop()} className={BUTTON}>Lempar bola</button>}
              {more && <button type="button" disabled={busy} aria-busy={busy} onClick={next} className={BUTTON}>Urutan Nama Berikutnya</button>}
              {(room === 'kasir' || room === 'tack' || (room === 'freezer' && !cold)) && <button type="button" onClick={onHelp} className={BUTTON}>Tanya WA</button>}
              {room === 'kasir' && <button type="button" onClick={onCart} className={BUTTON}>Keranjang</button>}
            </div>
            {(photosOnly || room === 'foto') && <p className="mt-2 text-[11px] leading-snug text-[#3D3731] pointer-events-auto">
              Pemilik boleh kapan saja menolak foto anabulnya untuk tampil di sini.{' '}
              <a href={REMOVE_URL} target="_blank" rel="noopener noreferrer" className="inline-block py-1 font-semibold text-emerald-800 underline">Hubungi admin</a>
            </p>}
            {home && <div className="mt-1 text-[#3D3731] pointer-events-auto">{footer}</div>}
          </div>
          {home && invite}
        </div>
        {!photosOnly && <div className="absolute z-20 right-[calc(var(--panel,0px)+12px)] top-3 sm:top-5 grid gap-1.5 sm:gap-2">
          <button type="button" aria-label="Zoom masuk" title="Zoom masuk" disabled={!active} onClick={() => stage.park!.zoom(.75)} className={TOOL}><Plus className="w-5 h-5" aria-hidden="true" /></button>
          <button type="button" aria-label="Zoom keluar" title="Zoom keluar" disabled={!active} onClick={() => stage.park!.zoom(1.33)} className={TOOL}><Minus className="w-5 h-5" aria-hidden="true" /></button>
          <button type="button" aria-label="Putar denah" title="Putar denah" disabled={!active} onClick={() => stage.park!.turn()} className={TOOL}><RotateCw className="w-5 h-5" aria-hidden="true" /></button>
            <button type="button" role="switch" aria-label="Lampu" title="Lampu" aria-checked={lamp} disabled={!active} onClick={flip} className={`w-11 h-11 grid place-items-center rounded-full transition-colors duration-250 motion-reduce:transition-none cursor-pointer disabled:opacity-50 ${FOCUS} ${lamp ? 'bg-white text-amber-700 shadow-[0_0_18px_4px_rgba(252,211,77,.65)]' : 'bg-[#353B47] text-[#C9CED8] shadow-md'}`}>
            <Lightbulb className={`w-5 h-5 ${lamp ? 'fill-amber-300' : ''}`} aria-hidden="true" />
          </button>
        </div>}
        {/* --panel: lebar panel produk di App; --sudut: tempat tombol mengambang di kanan bawah. Supaya tidak saling menutupi. */}
        <div className="absolute z-10 left-0 right-[var(--panel,0px)] bottom-2 sm:bottom-3 pl-3 pr-3 sm:pl-5 sm:pr-[var(--sudut,1.25rem)] flex flex-col items-start gap-2 pointer-events-none">
          {photosOnly ? !failed && <div className="w-full px-4 sm:px-6 py-3 rounded-2xl overflow-x-clip bg-white/90 shadow-md pointer-events-auto"><FamilyPhotos onFail={() => setFailed(true)} /></div> : <>
          {home && active && hint && <p className="self-center max-w-full px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-[#0F4A4C]/95 text-xs sm:text-sm font-semibold text-center text-white">
            {matchMedia('(pointer:coarse)').matches ? 'Satu jari memutar, dua jari menggeser. Cubit untuk zoom, tekan pintu untuk masuk.' : 'Tarik untuk memutar, klik kanan dan tarik untuk menggeser. Gulir untuk zoom, tekan pintu untuk masuk.'}
          </p>}
          <MotionConfig reducedMotion="user">
          {/* Semua nama ruangan selalu terlihat: bila tidak muat sebaris, turun ke baris berikutnya. Di dalam ruangan menunya mengecil ke kiri bawah. */}
          <motion.nav ref={nav} layoutRoot aria-label="Pilih ruangan" className={`flex flex-wrap gap-0.5 w-fit max-w-full p-1 rounded-[22px] sm:rounded-[24px] bg-white/95 shadow-md pointer-events-auto ${home ? 'justify-center self-center min-[1440px]:relative min-[1440px]:left-[calc(var(--sudut,1.25rem)/2-10px)]' : ''}`}>
            {ROOMS.map((r) => (
              <button key={r.id} type="button" disabled={!active} aria-current={r.id === room} onClick={() => stage.park!.go(r.id)} className={`relative px-1 min-[410px]:px-1.5 rounded-full ${home ? 'h-10 sm:px-3.5 text-[clamp(9px,2.75vw,11px)] sm:text-[13px]' : 'h-8 sm:px-2.5 text-[clamp(9px,2.6vw,10.5px)] sm:text-[11px]'} font-semibold whitespace-nowrap transition-colors duration-250 cursor-pointer disabled:opacity-50 ${r.id === room ? 'text-white' : 'text-[#262320] hover:bg-[#EDE6DC]'}`}>
                {r.id === room && <motion.span data-pil layoutId="pil-ruangan" layoutDependency={room} transition={{ type: 'spring', stiffness: 380, damping: 34 }} className="absolute inset-0 rounded-full bg-[#0F4A4C]" />}
                <span className="relative">{r.short}</span>
              </button>
            ))}
          </motion.nav>
          </MotionConfig>
          </>}
        </div>
      </div>
      <p role="status" className="sr-only">{said}</p>
    </section>
  );
};
