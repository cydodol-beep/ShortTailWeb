import { useEffect, useRef, useState } from 'react';
import { customerAuth } from './customerAuth';
import { formatRupiah } from './utils';

export interface Reward { id: string; name: string; kind: 'product' | 'discount' | 'shipping'; points: number; value: number }
export interface Step { name: string; need: number }
/** Jawaban my_loyalty() di database. */
export interface MyPoints {
  active: boolean; points: number; added: number; expires_at: string | null;
  streak: number; streak_days: number; last_order_at: string | null; total: number;
  expire_months: number; min_multiple: number;
  /** Hanya ada saat program menyala untuk semua orang. */
  rupiah_per_point?: number; visit_points?: number;
  levels: Step[]; badges: (Step & { got: boolean })[]; rewards: Reward[];
}
export interface Program { enabled: boolean; rupiah_per_point: number; visit_points: number }
/** Hasil memakai poin di pesanan yang baru dibuat. `failed`: pesanan tetap ada dengan harga biasa. */
export type PointsUsed = { reward: Reward; left: number } | { failed: string };

export const MAP_STEPS = 12;
/** Langkah di peta: sesudah langkah 12 kembali ke 1. */
export const mapStep = (streak: number) => (streak > 0 ? ((streak - 1) % MAP_STEPS) + 1 : 0);

export function levelOf(m: Pick<MyPoints, 'levels' | 'total'>) {
  const index = Math.max(0, m.levels.filter((l) => m.total >= l.need).length - 1);
  const next = m.levels[index + 1] as Step | undefined;
  const from = m.levels[index].need;
  return { index, name: m.levels[index].name, next, percent: next ? ((m.total - from) / (next.need - from)) * 100 : 100 };
}

const jakartaDay = (at: Date | string) => new Date(at).toLocaleDateString('en-CA', { timeZone: 'Asia/Jakarta' });
/** Sisa hari untuk memesan lagi sebelum streak putus. */
export function streakLeft(m: Pick<MyPoints, 'last_order_at' | 'streak_days'>, now = new Date()) {
  if (!m.last_order_at) return 0;
  const passed = (Date.parse(jakartaDay(now)) - Date.parse(jakartaDay(m.last_order_at))) / 86_400_000;
  return Math.max(0, m.streak_days - passed);
}

export const minSpend = (r: Reward, m: Pick<MyPoints, 'min_multiple'>) => r.value * m.min_multiple;
/** Hadiah yang poinnya cukup: yang bisa dipakai sekarang dulu (nilai terbesar), lalu yang paling sedikit kurangnya. */
export function offers(m: Pick<MyPoints, 'points' | 'min_multiple' | 'rewards'>, spend: number) {
  return m.rewards
    .filter((r) => r.points <= m.points)
    .map((r) => ({ ...r, short: Math.max(0, minSpend(r, m) - spend) }))
    .sort((a, b) => Number(a.short > 0) - Number(b.short > 0) || (a.short > 0 ? a.value - b.value : b.value - a.value));
}

/** Hanya potongan harga yang langsung mengurangi total; ongkir dihitung admin. */
export const cutNow = (r?: Reward | null) => (r?.kind === 'discount' ? r.value : 0);
export const rewardEffect = (r: Reward) => (r.kind === 'discount' ? `−${formatRupiah(r.value)}` : r.kind === 'shipping' ? 'Dihitung admin' : 'Gratis');

/** Poin pelanggan yang login. Gagal dibaca atau program mati = null, dan toko berjalan seperti biasa. */
export function usePoints(customerId: string | null, guest: boolean) {
  const [mine, setMine] = useState<MyPoints | null>(null);
  const [program, setProgram] = useState<Program | null>(null);
  const reload = useRef(async () => {});

  useEffect(() => {
    setMine(null);
    if (!customerId) return;
    let live = true;
    let day = '';
    const load = async () => {
      const { data, error } = await customerAuth.rpc('my_loyalty');
      if (!live || error) return;
      day = jakartaDay(new Date());
      // Poin harian hanya dilaporkan sekali; jangan hilang sebelum animasinya sempat tampil.
      setMine((prev) => (data?.active ? { ...data, added: data.added + (prev?.added ?? 0) } : null));
    };
    reload.current = load;
    void load();
    // Tab yang dibiarkan terbuka tetap mendapat poin hari berikutnya.
    const back = () => { if (document.visibilityState === 'visible' && day && day !== jakartaDay(new Date())) void load(); };
    document.addEventListener('visibilitychange', back);
    return () => { live = false; reload.current = async () => {}; document.removeEventListener('visibilitychange', back); };
  }, [customerId]);

  useEffect(() => {
    if (!(guest || mine) || program) return;
    let live = true;
    customerAuth.rpc('loyalty_public').then(({ data }) => { if (live && data) setProgram(data as Program); });
    return () => { live = false; };
  }, [guest, !mine, program]);

  return {
    mine: mine && { ...mine, rupiah_per_point: program?.rupiah_per_point, visit_points: program?.visit_points },
    program: program?.enabled ? program : null,
    reload: () => reload.current(),
    coinsSeen: () => setMine((prev) => prev && { ...prev, added: 0 }),
  };
}

/** Memasang hadiah di pesanan yang baru dibuat. Database memeriksa saldo dan minimal belanjanya lagi, lalu memotong totalnya. */
export async function spendPoints(orderId: string, reward: Reward): Promise<{ used: PointsUsed; total?: number }> {
  const lost = { data: null, error: { code: '', message: '' } };
  const { data, error } = await customerAuth.rpc('loyalty_checkout', { p_order: orderId, p_reward: reward.id }).abortSignal(AbortSignal.timeout(15_000)).then((r) => r, () => lost);
  if (!error) return { used: { reward, left: data.points }, total: Number(data.total) };
  // Bukan kode dari database = jaringan putus: poinnya mungkin sudah terpasang.
  return { used: { failed: String(error.code).length >= 5 ? `${error.message}. Pesanan tetap dibuat dengan harga biasa dan poin Anda tidak berkurang.` : 'Koneksi terputus saat memasang poin. Admin akan memastikan totalnya lewat WhatsApp.' } };
}
