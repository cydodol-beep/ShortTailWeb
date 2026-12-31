/** Denah dibuka dengan suasana siang atau malam, menurut jam di perangkat pengunjung. */
export const isDay = (now: Date) => now.getHours() >= 5 && now.getHours() < 16;

/** Jumlah anabul yang berjalan sekaligus di rumput. */
export const petsFor = (width: number) => (width < 640 ? 4 : 6);
