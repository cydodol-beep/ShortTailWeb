// Pembagian baris ke halaman cetak (blueprint 5.4). Murni hitungan, tanpa DOM.

/**
 * Mengembalikan jumlah baris per halaman.
 * @param heights      tinggi tiap baris (px)
 * @param capacity     ruang baris per halaman
 * @param lastCapacity ruang baris di halaman terakhir (dikurangi bagian total/kaki)
 * @param perPage      jumlah baris tetap dari pengaturan; null = otomatis
 *
 * Otomatis: jumlah halaman paling sedikit, lalu diratakan agar halaman terakhir tidak hampir kosong.
 * Jumlah tetap: tinggi halaman tetap dihormati, jadi baris tidak pernah terpotong.
 */
export function paginate(heights: number[], capacity: number, lastCapacity: number, perPage: number | null): number[] {
  if (perPage) {
    const pages: number[] = [];
    const sums: number[] = [];
    for (const h of heights) {
      const last = pages.length - 1;
      if (last < 0 || pages[last] >= perPage || sums[last] + h > capacity) {
        pages.push(1);
        sums.push(h);
      } else {
        pages[last]++;
        sums[last] += h;
      }
    }
    if (pages.length === 0) return [0];
    // Bagian total tidak muat di bawah baris terakhir: pindahkan baris dari belakang ke halaman baru.
    let moved = 0;
    let index = heights.length - 1;
    const end = pages.length - 1;
    let movedHeight = 0;
    while (pages[end] > 1 && sums[end] > lastCapacity && movedHeight + heights[index] <= lastCapacity) {
      sums[end] -= heights[index];
      movedHeight += heights[index--];
      pages[end]--;
      moved++;
    }
    if (sums[end] > lastCapacity || moved) pages.push(moved);
    return pages;
  }

  // Isi dari belakang: halaman terakhir punya ruang lebih kecil.
  const fill = (limit: number): number[] => {
    const pages: number[] = [];
    let i = heights.length - 1;
    do {
      const room = Math.min(limit, pages.length === 0 ? lastCapacity : capacity);
      let used = 0;
      let count = 0;
      while (i >= 0 && used + heights[i] <= room) {
        used += heights[i--];
        count++;
      }
      // Baris yang lebih tinggi dari satu halaman ditaruh sendiri supaya tidak berputar tanpa akhir.
      if (count === 0 && pages.length > 0 && i >= 0) {
        i--;
        count = 1;
      }
      pages.unshift(count);
    } while (i >= 0);
    return pages;
  };

  let best = fill(capacity);
  let low = Math.max(0, ...heights);
  let high = capacity;
  while (high - low > 1) {
    const middle = (low + high) / 2;
    const candidate = fill(middle);
    if (candidate.length <= best.length) {
      best = candidate;
      high = middle;
    } else low = middle;
  }
  return best;
}
