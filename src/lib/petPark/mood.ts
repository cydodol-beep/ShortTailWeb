export type Mood = 'pagi' | 'senja' | 'malam';

/** Suasana taman menurut jam di perangkat pengunjung. */
export function moodAt(now: Date): Mood {
  const hour = now.getHours() + now.getMinutes() / 60;
  return hour >= 5 && hour < 16 ? 'pagi' : hour >= 16 && hour < 18.5 ? 'senja' : 'malam';
}

/** Tinggi lantai tambahan di bawah taman, tempat warnanya memudar ke warna halaman di balik tombol. Sudah termasuk di tinggi kotak ShortTailFamily. */
export const FADE = 96;

/** Jumlah anabul yang berjalan sekaligus. */
export const petsFor = (width: number) => (width < 480 ? 3 : width < 760 ? 5 : 6);
