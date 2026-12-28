import { customerAuth } from './customerAuth';

export interface MyAgreement {
  number: string;
  /** 'paper': ditandatangani di kertas dan dicatat admin. */
  status: 'draft' | 'signed' | 'done' | 'paper';
  fix_reason: string | null;
  store: { name: string | null; owner: string | null; address: string | null; nib: string | null };
  suggested: { name: string | null; address: string | null } | null;
  /** ShortTail sudah mengaktifkan teks perjanjian. */
  ready: boolean;
  text: string | null;
  text_hash: string | null;
  signature: string | null;
  signed_at: string | null;
  stamped_at: string | null;
  paper_date: string | null;
  has_ktp: boolean;
  history: { number: string; date: string | null; current: boolean }[];
}

/** Null bila belum ada perjanjian, atau SQL-nya belum dijalankan. Gangguan lain dilempar. */
export async function loadMyAgreement(): Promise<MyAgreement | null> {
  const { data, error } = await customerAuth.rpc('my_reseller_agreement').abortSignal(AbortSignal.timeout(8000));
  if (!error) return data as MyAgreement | null;
  if (/^(PGRST202|42501|PGRST30)/.test(error.code ?? '')) return null;
  throw error;
}

export function agreementNotice(a: Pick<MyAgreement, 'number' | 'status' | 'ready' | 'fix_reason'> | null): string | null {
  if (a?.status === 'signed') return `Perjanjian ${a.number} menunggu tanda tangan ShortTail.`;
  if (a?.status !== 'draft') return null;
  if (a.fix_reason) return `Perjanjian ${a.number} perlu diperbaiki: ${a.fix_reason}`;
  return a.ready ? `Perjanjian ${a.number} belum ditandatangani.` : `Perjanjian ${a.number} sedang disiapkan ShortTail. Data toko sudah bisa diisi.`;
}

export type AgreementBlock = { kind: 'judul' | 'pasal' | 'butir' | 'teks'; text: string };
/** Teks biasa: "# " judul, "## " pasal, "1. " atau "- " butir. Tidak ada HTML yang dijalankan. */
export const agreementBlocks = (text: string): AgreementBlock[] =>
  text.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
    if (line.startsWith('## ')) return { kind: 'pasal', text: line.slice(3) };
    if (line.startsWith('# ')) return { kind: 'judul', text: line.slice(2) };
    return { kind: /^(\d+\.|-) /.test(line) ? 'butir' : 'teks', text: line };
  });

/** Goresan menjadi garis SVG. Kosong bila belum bisa disebut tanda tangan. Batas panjangnya sama dengan di database. */
export function strokesToPath(strokes: [number, number][][]): string {
  const path = strokes.filter((s) => s.length > 1).map((s) => `M${s.map(([x, y]) => `${Math.round(x)} ${Math.round(y)}`).join('L')}`).join('');
  return path.length >= 20 && path.length <= 60000 ? path : '';
}

export const KTP_MARK = 'HANYA UNTUK PERJANJIAN RESELLER SHORTTAIL.ID';
const MAX_SIDE = 1280;
const MAX_LENGTH = 700_000;

/** Berjalan di perangkat reseller, sehingga foto aslinya tidak pernah dikirim. */
export async function ktpToWatermarkedGray(file: File, number: string): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    // Dihitung per titik karena ctx.filter tidak ada di sebagian iPhone.
    const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 0; i < pixels.data.length; i += 4) {
      pixels.data[i] = pixels.data[i + 1] = pixels.data[i + 2] = 0.299 * pixels.data[i] + 0.587 * pixels.data[i + 1] + 0.114 * pixels.data[i + 2];
    }
    ctx.putImageData(pixels, 0, 0);

    const date = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Asia/Jakarta' });
    const mark = `${KTP_MARK} · ${number} · ${date}   `;
    const size = Math.max(12, Math.round(Math.max(canvas.width, canvas.height) / 45));
    const reach = Math.hypot(canvas.width, canvas.height);
    ctx.translate(canvas.width / 2, canvas.height / 2);
    ctx.rotate(-Math.PI / 8);
    ctx.font = `bold ${size}px sans-serif`;
    ctx.lineWidth = size / 6;
    ctx.strokeStyle = 'rgba(255,255,255,0.45)';
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    const width = ctx.measureText(mark).width;
    for (let row = 0, y = -reach / 2; y < reach / 2; row++, y += size * 3.2) {
      for (let x = -reach / 2 - (row % 2 ? width / 2 : 0); x < reach / 2; x += width) {
        ctx.strokeText(mark, x, y);
        ctx.fillText(mark, x, y);
      }
    }
    for (const quality of [0.82, 0.65, 0.5, 0.35]) {
      const result = canvas.toDataURL('image/jpeg', quality);
      if (result.length <= MAX_LENGTH) return result;
    }
    throw new Error('Foto terlalu besar.');
  } catch {
    throw new Error('Foto tidak bisa dibaca. Coba foto lain (JPG atau PNG).');
  } finally {
    URL.revokeObjectURL(url);
  }
}
