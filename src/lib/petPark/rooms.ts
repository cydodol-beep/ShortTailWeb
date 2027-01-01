export type RoomId = 'denah' | 'anjing' | 'kucing' | 'kuda' | 'rakAnjing' | 'rakKucing' | 'freezer' | 'perfume' | 'tack' | 'foto' | 'kasir';
export interface Room {
  id: RoomId; name: string; short: string; text: string;
  /** Jenis hewan di POS yang produknya dibuka dari ruangan ini. */
  section?: 'Dog' | 'Cat' | 'Horse';
  /** Kategori yang tombolnya tampil di ruangan ini, bila ada di POS dan ada isinya. */
  categories?: string[];
  /** Letak label di denah, dan titik tempat berhenti bila namanya lain. */
  at?: [number, number]; stop?: string;
}
const FOOD = ['Snack', 'Dental Treats', 'Food Topper'];

/** Ruangan di denah. Terpisah dari kode 3D supaya tombolnya bisa tampil lebih dulu. */
const ALL_ROOMS: Room[] = [
  { id: 'denah', name: 'Denah', short: 'Denah', text: 'Tekan pintu untuk masuk, atau pilih ruangan.' },
  { id: 'anjing', name: 'Ruang Anjing', short: 'Anjing', text: 'Anabul anjing pelanggan bermain di sini.', section: 'Dog', at: [2.5, 10.8] },
  { id: 'kucing', name: 'Ruang Kucing', short: 'Kucing', text: 'Anabul kucing pelanggan memanjat di sini.', section: 'Cat', at: [2.6, 2.8] },
  { id: 'kuda', name: 'The Barn', short: 'The Barn', text: 'Khusus anabul kuda.', section: 'Horse', at: [14.5, -6.5], stop: 'lapangan' },
  { id: 'rakKucing', name: 'Rak Kucing', short: 'Rak Kucing', text: 'Makanan dan perlengkapan kucing.', section: 'Cat', categories: FOOD, at: [10.2, 11] },
  { id: 'rakAnjing', name: 'Rak Anjing', short: 'Rak Anjing', text: 'Makanan dan perlengkapan anjing, di dua sisi rak.', section: 'Dog', categories: FOOD, at: [7, 11.6] },
  { id: 'freezer', name: 'Freezer', short: 'Freezer', text: 'Makanan dingin dan beku untuk anabul.', at: [9.1, 14.2] },
  { id: 'perfume', name: 'Perfume & Goods', short: 'Perfume & Goods', text: 'Wewangian, perlengkapan, dan tag anabul.', categories: ['Perfume', 'Essential Oil', 'Goods', 'Tag'], at: [8.2, 1.3] },
  { id: 'foto', name: 'Dinding Foto', short: 'Dinding Foto', text: 'Foto anabul pelanggan yang sudah jadi keluarga.', at: [13.1, 9.8] },
  { id: 'tack', name: 'Produk Kuda', short: 'Produk Kuda', text: 'Pelana, helm, dan perlengkapan kuda.', section: 'Horse', at: [12.3, 1.6] },
  { id: 'kasir', name: 'Kasir', short: 'Kasir', text: 'Selamat datang. Tanya admin atau buka keranjang.', at: [8.35, 6.1] },
];
export const ROOMS: Room[] = [];

export type DoorId = 'depan' | 'kuda';
/** Titik berhenti: letak mata di lantai, yang dilihat (`tall`: di layar tegak), dan titik lain yang bisa dituju dari sini. `far`: titik di seberang pintu, tanpa tombol. `exit`: pintu keluarnya. */
interface Stop { pos: [number, number]; look: [number, number, number]; tall?: [number, number, number]; room: RoomId; name?: string; next: string[]; far?: string[]; exit?: DoorId }
export const STOPS: Record<string, Stop> = {
  kasir: { pos: [11.9, 6.1], look: [8.35, 1, 6.1], room: 'kasir', next: ['kucing', 'perfume', 'tack', 'foto', 'rakKucing'], far: ['gerbang'], exit: 'depan' },
  tack: { pos: [10.75, 4.15], look: [12.35, 1.3, .9], room: 'tack', next: ['kasir', 'perfume'] },
  foto: { pos: [10.95, 9.7], look: [13.1, 1.72, 9.7], room: 'foto', next: ['kasir', 'rakKucing'] },
  perfume: { pos: [10.7, 3.05], look: [8.6, 1.35, .2], room: 'perfume', next: ['tack', 'kasir'] },
  kucing: { pos: [6.75, 8.1], look: [2.6, 1.2, 2.5], room: 'kucing', next: ['dalam', 'anjing', 'rakAnjing', 'kasir'] },
  dalam: { pos: [4.85, 3.55], look: [1.2, 1.15, 1.2], room: 'kucing', name: 'Masuk', next: ['kucing'] },
  anjing: { pos: [5.75, 7.55], look: [2, .7, 10.9], tall: [2.9, .6, 12.4], room: 'anjing', next: ['kucing', 'rakAnjing', 'belakang'] },
  rakKucing: { pos: [11.75, 8.35], look: [10.5, 1.05, 11.6], room: 'rakKucing', next: ['kasir', 'foto', 'rakAnjing'] },
  rakAnjing: { pos: [8.85, 8.5], look: [7.3, 1.15, 12.2], room: 'rakAnjing', next: ['freezer', 'belakang', 'rakKucing', 'kucing'] },
  belakang: { pos: [5.72, 8.45], look: [6.75, 1.15, 12.2], room: 'rakAnjing', name: 'Sisi Belakang', next: ['rakAnjing', 'anjing'] },
  freezer: { pos: [8.75, 11.2], look: [9.1, 1.35, 14.3], room: 'freezer', next: ['rakAnjing'] },
  gerbang: { pos: [16.4, -2.2], look: [12.5, 1, -7.5], room: 'kuda', name: 'Gerbang', next: ['lapangan', 'kandang', 'kasir'], exit: 'kuda' },
  lapangan: { pos: [18.3, -3.2], look: [14.6, .9, -8.2], tall: [15.6, 1.9, -7.8], room: 'kuda', name: 'Lapangan', next: ['gerbang', 'kandang'] },
  kandang: { pos: [8.9, -9.1], look: [6.1, 1.25, -4.4], room: 'kuda', name: 'Kandang', next: ['lapangan', 'gerbang'] },
};
const ALL_STOPS = { ...STOPS }, without = Object.fromEntries(Object.entries(STOPS).filter(([id]) => id !== 'tack').map(([id, s]) => [id, { ...s, next: s.next.filter((n) => n !== 'tack') }]));
export let tackOpen = false;
/** Ruang Produk Kuda, diatur admin di POS. false: dikosongkan beserta menunya. Dipanggil sebelum denah dibangun; tiap keadaan punya berkas cahayanya sendiri. */
export function openTack(on: boolean) { tackOpen = on; ROOMS.splice(0, ROOMS.length, ...ALL_ROOMS.filter((r) => on || r.id !== 'tack')); delete STOPS.tack; Object.assign(STOPS, on ? ALL_STOPS : without); }
openTack(false);
/** Belokan di antara dua titik, berlaku bolak-balik. Isi ketiga: pintu yang dibuka saat menuju ke sana. */
export const TURNS: Record<string, [number, number, DoorId?][]> = {
  'kasir>kucing': [[10.6, 8.2]], 'rakKucing>rakAnjing': [[10.2, 8.2]], 'rakAnjing>belakang': [[7.6, 8.2]], 'rakAnjing>kucing': [[7.9, 8.2]], 'kucing>dalam': [[6.15, 6.9], [6.15, 3.2]],
  'kasir>gerbang': [[16.4, 6.1, 'depan'], [16.4, 1.2, 'kuda']], 'lapangan>kandang': [[14, -9.1]], 'gerbang>kandang': [[14, -8.6]],
};
export const DOORS: Record<DoorId, { name: string; at: [number, number]; outside: [number, number]; yaw: number; stop: string }> = {
  depan: { name: 'Pintu Depan', at: [13.9, 6.1], outside: [17.2, 6.1], yaw: -Math.PI / 2, stop: 'kasir' },
  kuda: { name: 'Barn Gate', at: [16.4, -.4], outside: [16.4, 4.2], yaw: 0, stop: 'gerbang' },
};

/** Titik yang dilewati dari satu titik ke titik lain, tanpa titik asalnya. */
export function route(from: string, to: string): string[] {
  const before: Record<string, string | null> = { [from]: null }, queue = [from];
  while (queue.length && !(to in before)) { const a = queue.shift()!; for (const b of [...STOPS[a].next, ...STOPS[a].far ?? []]) if (!(b in before)) { before[b] = a; queue.push(b); } }
  const path: string[] = [];
  for (let a: string | null = to; a && a !== from; a = before[a]) path.unshift(a);
  return path;
}
