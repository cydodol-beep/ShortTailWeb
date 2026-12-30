import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useBackClose } from '../lib/backClose';
import { supabase } from '../lib/supabase';

const originals = new Map<string, string>(); // yang sudah diunduh tidak diunduh lagi

interface PhotoZoomProps {
  name: string;
  /** Yang sudah tampil di rincian; terlihat selama foto asli dimuat. */
  photo: string;
  /** Kosong: `photo` sudah foto aslinya. */
  productId?: string;
  onClose: () => void;
}

/** Foto produk sebesar layar. Foto asli baru diunduh di sini, supaya rak dan rincian tetap ringan. */
export const PhotoZoom: React.FC<PhotoZoomProps> = ({ name, photo, productId, onClose }) => {
  const ref = useRef<HTMLDialogElement>(null);
  const [original, setOriginal] = useState(productId ? originals.get(productId) : photo);
  const [failed, setFailed] = useState(false);
  const [ratio, setRatio] = useState(1); // lebar : tinggi, supaya area di luar foto tetap bisa diklik untuk menutup
  const close = () => ref.current?.close(); // fokus kembali ke tombol perbesar, lalu onClose
  useBackClose(true, close);
  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal();
    if (original || !productId) return;
    let current = true;
    (async () => {
      const { data, error } = await supabase.from('products').select('main_image_url').eq('id', productId).maybeSingle();
      if (error || !data?.main_image_url) throw error || new Error('foto asli tidak ada');
      const img = new Image();
      img.src = data.main_image_url;
      await img.decode();
      originals.set(productId, data.main_image_url);
      if (current) setOriginal(data.main_image_url);
    })().catch((err) => {
      console.warn('Foto asli gagal dimuat:', err);
      if (current) setFailed(true);
    });
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <dialog
      ref={ref}
      data-foto-besar
      aria-label={`Foto besar ${name}`}
      onClose={onClose}
      onClick={(e) => { if (!(e.target as Element).closest('img, button')) close(); }}
      className="m-0 h-dvh max-h-none w-full max-w-none bg-transparent p-3 backdrop:bg-slate-950/85 open:flex flex-col items-center justify-center gap-3"
    >
      <img
        src={original || photo}
        alt={name}
        onLoad={(e) => setRatio(e.currentTarget.naturalWidth / e.currentTarget.naturalHeight || 1)}
        style={{ width: `min(100%, 1080px, calc((100dvh - 6rem) * ${ratio}))` }}
        className="h-auto rounded-xl"
      />
      {!original && (
        <p role="status" className="rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-800">
          {failed ? 'Foto asli belum bisa dimuat. Tutup lalu coba lagi.' : 'Memuat foto asli…'}
        </p>
      )}
      <button type="button" onClick={close} aria-label="Tutup foto besar" className="absolute right-3 top-3 flex h-11 w-11 cursor-pointer items-center justify-center rounded-full bg-white text-slate-800 shadow-lg">
        <X className="h-5 w-5" aria-hidden="true" />
      </button>
    </dialog>
  );
};
