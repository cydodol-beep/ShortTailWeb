export type Mood = 'pagi' | 'senja' | 'malam';

/** Suasana taman menurut jam di perangkat pengunjung. */
export function moodAt(now: Date): Mood {
  const hour = now.getHours() + now.getMinutes() / 60;
  return hour >= 5 && hour < 16 ? 'pagi' : hour >= 16 && hour < 18.5 ? 'senja' : 'malam';
}

/** Tinggi lantai tambahan di bawah taman, tempat warnanya memudar ke warna halaman di balik tombol. Sudah termasuk di tinggi kotak ShortTailFamily. */
export const FADE = 96;

/** Langit tambahan di atas taman, tempat kartu judul. Juga sudah termasuk di tinggi kotak itu. */
export const SKY = 112;

/** Jumlah anabul yang berjalan sekaligus, dibagi dua baris. pet_wall mengirim paling banyak 12. */
export const petsFor = (width: number) => (width < 480 ? 6 : width < 760 ? 10 : 12);
