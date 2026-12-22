// Lokasi satu kali dan WhatsApp untuk halaman tag anabul.

/**
 * Harus dipanggil langsung di dalam klik, tanpa await sebelumnya. Safari iOS menolak
 * permintaan lokasi yang tidak berasal langsung dari sentuhan pengguna.
 * Ditolak, tidak didukung, atau terlalu lama menghasilkan null, bukan kesalahan.
 */
export function detectOneTimeGps(): Promise<string | null> {
  return new Promise((resolve) => {
    if (!('geolocation' in navigator)) return resolve(null);
    // Batas sendiri: timeout bawaan tidak menghitung waktu saat dialog izin dibiarkan terbuka.
    const limit = window.setTimeout(() => resolve(null), 15000);
    const done = (value: string | null) => {
      window.clearTimeout(limit);
      resolve(value);
    };
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => done(`https://maps.google.com/?q=${coords.latitude.toFixed(6)},${coords.longitude.toFixed(6)}`),
      () => done(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 },
    );
  });
}

export const petWhatsAppUrl = (phone: string, text: string) => `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;

/** Pindah di tab yang sama: window.open setelah menunggu lokasi akan diblokir sebagai pop-up. */
export function dispatchWhatsAppUrl(url: string): void {
  window.location.assign(url);
}
