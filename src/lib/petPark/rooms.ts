type Point = [number, number, number];
export type RoomId = 'denah' | 'produk' | 'main' | 'foto' | 'pajang' | 'santai' | 'kasir';
interface Room {
  id: RoomId; name: string; text: string;
  /** Kategori yang tombolnya tampil di ruangan ini, bila ada di POS. */
  categories?: string[];
  /** Letak label di denah, letak kamera, titik yang dilihat, lalu untuk layar tegak: tambahan tinggi dan jarak kamera. */
  at?: Point; eye?: Point; look?: Point; lift?: number; near?: number;
  /** Jarak kamera untuk layar lebar yang tidak terlalu lebar. */
  wide?: number;
}

/** Ruangan di denah petshop. Terpisah dari kode 3D supaya tombolnya bisa tampil lebih dulu. */
export const ROOMS: Room[] = [
  { id: 'denah', name: 'Denah', text: 'Toko online camilan, perlengkapan, dan tag nama untuk anabul. Tekan satu ruangan untuk masuk.' },
  { id: 'produk', name: 'Rak Produk', text: 'Snack, dental treats, topper, dan produk dingin di chiller dan freezer.', categories: ['Snack', 'Dental Treats', 'Food Topper'], at: [4.9, 3.3, .1], eye: [4.2, 1.9, 8.2], look: [4.95, 1.25, .8], lift: 1.5 },
  { id: 'pajang', name: 'Perfume & Goods', text: 'Wewangian, perlengkapan, dan tag anabul.', categories: ['Perfume', 'Essential Oil', 'Goods', 'Tag'], at: [11.2, 2.45, 6.1], eye: [3.6, 3.2, 6.7], look: [11.6, 1.1, 6.1] },
  { id: 'main', name: 'Keluarga ShortTail', text: 'Mereka sudah jadi keluarga. Anabulmu kapan menyusul?', at: [6.5, 1.9, 4.6], eye: [4.1, 4.3, 10.6], look: [7.3, .45, 4.7], near: 1.12, wide: 2.6 },
  { id: 'foto', name: 'Dinding Foto', text: 'Foto anabul pelanggan yang sudah jadi keluarga.', at: [11.9, 2.95, 1.7], eye: [6.6, 3.7, 1.5], look: [12, 1.62, 1.75], lift: 2, near: 1, wide: 2.1 },
  { id: 'santai', name: 'Sudut Santai', text: 'Tidur siang dulu, belanja kemudian.', at: [8.6, 1.5, 8.6], eye: [6.2, 2.3, 14.6], look: [8.4, .6, 8.9] },
  { id: 'kasir', name: 'Kasir', text: 'Bingung memilih? Tanya admin lewat WhatsApp.', at: [2.6, 1.9, 5.5], eye: [1.0, 2.5, 13.2], look: [2.5, 1.95, 4.9], wide: 2.5 },
];
