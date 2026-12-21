import { useState } from 'react';
import type React from 'react';
import { useAuth } from '../lib/auth';
import { shrinkToPng } from '../lib/image';
import { supabase } from '../lib/supabase';
import { ErrorLine } from './ui';

// Unggah media: gambar dikecilkan di browser -> media-incoming -> Edge Function process-media -> store-media.
// Pemeriksaan tipe di browser hanya untuk UX. Penegakan ada di bucket dan Edge Function.
type MediaTarget = 'logo' | 'qris' | 'product';

const MEDIA_ACCEPT: Record<MediaTarget, string> = {
  logo: 'image/jpeg,image/png,image/webp,image/svg+xml',
  qris: 'image/jpeg,image/png,image/webp',
  product: 'image/jpeg,image/png,image/webp',
};
// Sisi terpanjang (px). QRIS lebih besar supaya kodenya tetap mudah dipindai.
const MEDIA_MAX_PX: Record<MediaTarget, number> = { logo: 512, qris: 1024, product: 800 };

export function MediaUploader(props: {
  target: MediaTarget;
  label: string;
  currentUrl: string;
  disabled?: boolean;
  /** Penjelasan kapan hasilnya disimpan. */
  hint?: string;
  onUploaded: (url: string) => void;
}) {
  const { session } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function onPick(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || !supabase || !session) return;
    setError(null);
    if (file.size > 10 * 1024 * 1024) {
      setError('Ukuran file maksimal 10 MB.');
      return;
    }
    setBusy(true);
    const isSvg = file.type === 'image/svg+xml';
    let upload: Blob = file;
    if (!isSvg) {
      try {
        upload = await shrinkToPng(file, MEDIA_MAX_PX[props.target]);
      } catch {
        setBusy(false);
        setError('Gambar tidak bisa dibaca. Coba file JPG, PNG, atau WebP lain.');
        return;
      }
    }
    const path = `${session.user.id}/${crypto.randomUUID()}.${isSvg ? 'svg' : 'png'}`;
    const { error: upError } = await supabase.storage
      .from('media-incoming')
      .upload(path, upload, { contentType: upload.type, upsert: false });
    if (upError) {
      setBusy(false);
      setError(upError.message);
      return;
    }
    const { data, error: fnError } = await supabase.functions.invoke('process-media', { body: { path, target: props.target } });
    setBusy(false);
    if (fnError) {
      // Pesan asli dari Edge Function ada di body respons, bukan di fnError.message.
      const res = (fnError as { context?: unknown }).context;
      const body = res instanceof Response ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      setError(body?.error ?? fnError.message);
      // File asli tidak terpakai lagi jika pemrosesan gagal.
      await supabase.storage.from('media-incoming').remove([path]);
      return;
    }
    const url = (data as { url?: string } | null)?.url;
    if (url) props.onUploaded(url);
    else setError('Server tidak mengembalikan URL gambar.');
  }

  return (
    <div className="flex flex-col gap-2 text-sm">
      <span>{props.label}</span>
      {props.currentUrl && (
        <img src={props.currentUrl} alt="" className="h-16 w-auto self-start rounded border border-ink/20 bg-white p-1" />
      )}
      <input
        type="file"
        accept={MEDIA_ACCEPT[props.target]}
        disabled={props.disabled || busy}
        onChange={(e) => void onPick(e)}
        className="text-xs"
      />
      {busy && <span className="text-xs text-ink-muted">Memproses file…</span>}
      <ErrorLine message={error} />
      <span className="text-xs text-ink-muted">{props.hint ?? 'Hasil disimpan setelah Anda menekan Simpan pengaturan.'}</span>
    </div>
  );
}
