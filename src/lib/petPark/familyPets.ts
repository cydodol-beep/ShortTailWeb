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

interface Ring { total: number | null; pets: Map<number, FamilyPet> }
type Ask = (from: number, count: number) => PromiseLike<{ data: unknown; error: unknown }>;
const wall: Ask = (p_start, p_limit) => supabase.rpc('pet_wall', { p_start, p_limit }, { get: true }).abortSignal(AbortSignal.timeout(15_000));

// Bergantian, supaya dua permintaan bersamaan tidak mengunduh foto yang sama.
let queue: Promise<void> = Promise.resolve();
/** Memuat anabul ke-`from` dan seterusnya dari daftar campur. Yang sudah ada tidak diminta lagi. */
export const loadPets = (from: number, count: number) => (queue = queue.catch(() => {}).then(() => fill(visit, wall, from, count)));

async function fill(ring: Ring, ask: Ask, from: number, count: number): Promise<void> {
  const at = (i: number) => ((i % ring.total!) + ring.total!) % ring.total!;
  if (ring.total !== null && Array.from({ length: Math.min(count, ring.total) }, (_, i) => at(from + i)).every((n) => ring.pets.has(n))) return;
  const first = ring.total === null ? 0 : at(from);
  const { data, error } = await ask(start + first, count);
  if (error) throw error;
  const rows = data as (FamilyPet & { total: number })[];
  // Jumlah dipegang dari permintaan pertama, supaya urutannya tetap walau admin sedang mengubah daftarnya.
  ring.total ??= rows[0]?.total ?? 0;
  // Yang sudah ada dipertahankan: denah mengenali anabul dari objeknya.
  rows.forEach((pet, i) => { const n = (first + i) % ring.total!; if (!ring.pets.has(n)) ring.pets.set(n, pet); });
}

/** Ruangan hewan di denah. Jenis selain kucing dan kuda bermain di ruang anjing. */
export type Room3 = 'dog' | 'cat' | 'horse';
export const roomOf = (pet: FamilyPet): Room3 => (pet.kind === 'cat' || pet.kind === 'horse' ? pet.kind : 'dog');
/** Pembagian anabul di tiga ruangan. Kudanya ditambah untuk mengisi bilik kandang. */
export const share = (count: number): Record<Room3, number> => ({ dog: Math.ceil(count / 3), cat: Math.floor((count + 1) / 3), horse: count >= 6 ? 7 : count >= 4 ? 4 : 2 });

const ring = () => ({ total: null as number | null, pets: new Map<number, FamilyPet>(), queue: Promise.resolve() as Promise<void> });
const rings = { dog: ring(), cat: ring(), horse: ring() };
export const roomTotal = (room: Room3) => rings[room].total ?? 0;

/** Anabul ke-`from` dan seterusnya di satu ruangan, melingkar dan tanpa pengulangan. */
export async function loadRoom(room: Room3, from: number, count: number): Promise<FamilyPet[]> {
  const r = rings[room];
  await (r.queue = r.queue.catch(() => {}).then(() => fill(r, (p_start, p_limit) => supabase.rpc('pet_wall_kind', { p_kind: room, p_start, p_limit }, { get: true }).abortSignal(AbortSignal.timeout(15_000)), from, count))
    .catch(async (error) => {
      if (r.total !== null) throw error; // sudah pernah terisi: yang lama tetap tampil
      // Fungsinya belum ada di database atau gagal: disaring dari dua belas anabul pertama daftar campur.
      await loadPets(0, 12);
      const pets = [...visit.pets.values()].filter((pet) => roomOf(pet) === room);
      Object.assign(r, { total: pets.length, pets: new Map(pets.entries()) });
    }));
  return Array.from({ length: Math.min(count, r.total!) }, (_, i) => r.pets.get((((from + i) % r.total!) + r.total!) % r.total!)!);
}
