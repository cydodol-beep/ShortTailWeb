import { customerAuth } from '../customerAuth';
import { supabase } from '../supabase';

export interface FamilyPet { name: string; photo: string; kind?: string; coat?: string | null }

// Tiap kunjungan mulai dari posisi lain. Disimpan di luar komponen supaya tidak dimuat ulang sesudah mencari produk.
const start = Math.floor(Math.random() * 1_000_000);
/** Kurang dari ini, anabul pelanggan tidak ditampilkan. */
export const MIN_PETS = 4;
export const visit = { total: null as number | null, pets: new Map<number, FamilyPet>() };
/** Daftarnya melingkar: urutan berapa pun, juga negatif, menunjuk ke satu anabul. */
export const slot = (i: number) => { const n = visit.total!; return ((i % n) + n) % n; };

let mine = { owner: undefined as string | undefined, pets: [] as FamilyPet[] };
/** Anabul milik pelanggan yang login, hanya yang memang tampil di taman. Sekali per kunjungan. */
export async function loadMine(owner?: string): Promise<FamilyPet[]> {
  if (owner !== mine.owner) {
    const { data, error } = owner ? await customerAuth.rpc('my_wall_pets').abortSignal(AbortSignal.timeout(15_000)) : { data: [], error: null };
    if (error) throw error;
    mine = { owner, pets: data as FamilyPet[] };
  }
  return mine.pets;
}

// Bergantian, supaya dua permintaan bersamaan tidak mengunduh foto yang sama.
let queue: Promise<void> = Promise.resolve();
/** Memuat anabul ke-`from` dan seterusnya. Yang sudah ada tidak diminta lagi. */
export const loadPets = (from: number, count: number) => (queue = queue.catch(() => {}).then(() => fetchPets(from, count)));

async function fetchPets(from: number, count: number): Promise<void> {
  if (visit.total !== null && Array.from({ length: count }, (_, i) => slot(from + i)).every((n) => visit.pets.has(n))) return;
  const first = visit.total === null ? 0 : slot(from);
  const { data, error } = await supabase.rpc('pet_wall', { p_start: start + first, p_limit: count }, { get: true }).abortSignal(AbortSignal.timeout(15_000));
  if (error) throw error;
  const rows = data as (FamilyPet & { total: number })[];
  // Jumlah dipegang dari permintaan pertama, supaya urutannya tetap walau admin sedang mengubah daftarnya.
  visit.total ??= rows[0]?.total ?? 0;
  rows.forEach((pet, i) => visit.pets.set((first + i) % visit.total!, pet));
}
