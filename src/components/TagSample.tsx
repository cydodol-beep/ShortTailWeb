import React, { useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { TAG_SAMPLES, type Product3D, type SampleKind } from '../lib/custom3d/rules';
import { PublicPetTagPage } from '../pages/LostAndFound';
import { PublicAnabulPassportPage } from '../pages/AnabulPassport';
import { PetBioSection, type PetBioDetails } from './PetBioSection';
import { Sheet } from './Sheet';

const BAWAAN = /\bBoss\b/g;
const ISI_KUCING: Omit<PetBioDetails, 'name'> = {
  type: 'Kucing', breed: 'Domestik', gender: 'Betina', weight: '4 kg', age: '2 tahun',
  character: 'Manja, suka duduk di pangkuan', loves: 'Dielus di dagu dan main bola kecil', food: 'Makanan basah rasa salmon, dua kali sehari',
  allergic: 'Tidak cocok dengan susu sapi', notes: 'Takut suara keras. Dekati pelan-pelan, ya.',
};
const ISI_ANJING: Omit<PetBioDetails, 'name'> = {
  type: 'Anjing', breed: 'Mix', gender: 'Jantan', weight: '5 kg', age: '3 tahun',
  character: 'Ramah dan aktif, senang bertemu orang baru', loves: 'Jalan sore dan main lempar bola', food: 'Makanan kering, dua kali sehari',
  allergic: 'Tidak cocok dengan daging ayam', notes: 'Takut petir. Tenangkan dengan suara lembut, ya.',
};
const focusOnMount = (el: HTMLElement | null) => el?.focus();

/** Halaman QR yang sebenarnya dengan data bawaannya; nama dan fotonya diganti di sini supaya kode halaman QR tidak disentuh. */
const SamplePage: React.FC<{ kind: SampleKind; name: string; photo?: string | null; bio: Omit<PetBioDetails, 'name'> }> = ({ kind, name, photo, bio }) => {
  const box = useRef<HTMLDivElement>(null);
  const [bioSlot, setBioSlot] = useState<HTMLElement | null>(null);
  useLayoutEffect(() => {
    const root = box.current!;
    const fill = () => {
      if (!root.querySelector('h1')) return false;
      const texts = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      while (name && texts.nextNode()) {
        const node = texts.currentNode as Text;
        if (node.data.search(BAWAAN) >= 0) node.data = node.data.replace(BAWAAN, () => name);
      }
      const image = root.querySelector<HTMLImageElement>('img[src*="Screenshot"]');
      if (photo && image) {
        image.src = photo;
        image.className = 'w-full h-full object-cover';
      }
      const mark = document.createElement('span');
      mark.textContent = 'Foto hanya ilustrasi';
      mark.className = 'absolute inset-x-0 bottom-[18%] py-0.5 bg-black/60 text-white text-[10px] font-bold text-center whitespace-nowrap';
      image?.after(mark);
      // Kartu detail aslinya tidak tampil tanpa data anabul, jadi dipasang di tempat yang sama: di atas kartu WhatsApp.
      const contact = kind === 'passport' && [...root.querySelectorAll('button')].find((b) => /Contact my Owner/.test(b.textContent || ''))?.closest('.mt-3');
      if (contact) {
        const slot = document.createElement('div');
        slot.dataset.isi = '';
        contact.before(slot);
        setBioSlot(slot);
      }
      return true;
    };
    if (fill()) return;
    const watch = new MutationObserver(() => { if (fill()) watch.disconnect(); });
    watch.observe(root, { childList: true, subtree: true });
    return () => watch.disconnect();
  }, []);

  const Page = kind === 'tag' ? PublicPetTagPage : PublicAnabulPassportPage;
  return <div ref={box} inert className="[&>div]:min-h-0"><Page brandName="ShortTail.id" />{bioSlot && createPortal(<PetBioSection pet={{ ...bio, name: name || 'Boss' }} />, bioSlot)}</div>;
};

interface TagSampleProps {
  setting: Product3D;
  productName: string;
  kinds: SampleKind[];
  start: SampleKind;
  /** Kosong: memakai nama bawaan. */
  name: string;
  onClose: () => void;
}

export const TagSample: React.FC<TagSampleProps> = ({ setting, productName, kinds, start, name, onClose }) => {
  const [kind, setKind] = useState(start);
  const sample = TAG_SAMPLES.find((s) => s.kind === kind)!;
  return (
    <Sheet
      label="Contoh saat tag ditempel ke HP"
      onClose={onClose}
      wide={{ place: 'sm:items-center justify-center sm:p-4', panel: 'sm:rounded-3xl sm:max-w-md sm:max-h-[90vh] sm:border border-slate-200/80', from: { opacity: 0, scale: 0.97 }, transition: { duration: 0.18 } }}
    >
      <div className="px-4 pb-3 sm:pt-4 space-y-3 shrink-0 border-b border-slate-200">
        <div className="flex items-center justify-between gap-3">
          <h2 ref={focusOnMount} tabIndex={-1} className="text-base font-black text-slate-900 leading-snug outline-none">Saat tag ditempel ke HP</h2>
          <button type="button" onClick={onClose} title="Tutup" className="w-11 h-11 -mr-1 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-600 flex items-center justify-center shrink-0 cursor-pointer">
            <X className="w-5 h-5" />
          </button>
        </div>
        {kinds.length > 1 && (
          <div className="flex gap-1 rounded-xl border border-slate-300 bg-slate-100 p-1">
            {TAG_SAMPLES.filter((s) => kinds.includes(s.kind)).map((s) => (
              <button
                key={s.kind} type="button" aria-pressed={s.kind === kind} onClick={() => setKind(s.kind)}
                className={`flex-1 min-h-11 rounded-lg border text-sm cursor-pointer ${s.kind === kind ? 'border-emerald-600 bg-white font-bold text-emerald-700' : 'border-transparent text-slate-700'}`}
              >
                {s.label}
              </button>
            ))}
          </div>
        )}
        <p className="text-sm text-slate-700 leading-relaxed break-words">{setting[sample.note]?.trim() || sample.text}</p>
      </div>
      <div key={kind} role="img" aria-label={`Contoh halaman ${sample.label} untuk ${name || 'Boss'}`} className="overflow-y-auto min-h-0 flex-1">
        <SamplePage kind={kind} name={name} photo={setting.sample_photo_url} bio={/cat|kucing/i.test(productName) ? ISI_KUCING : ISI_ANJING} />
      </div>
      <div className="px-4 py-3 border-t border-slate-200 bg-slate-50 shrink-0">
        <p className="text-xs text-slate-600 text-center mb-2">Ini hanya data contoh. Tombol di halamannya tidak aktif.</p>
        <button type="button" onClick={onClose} className="w-full min-h-12 rounded-2xl bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-bold cursor-pointer">Kembali ke tag</button>
      </div>
    </Sheet>
  );
};
