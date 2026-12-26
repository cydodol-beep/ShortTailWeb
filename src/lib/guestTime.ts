import { useEffect, useState } from 'react';

/** Tamu boleh melihat-lihat selama ini per kunjungan sebelum wajib masuk. */
const LIMIT_SECONDS = 5 * 60;
const KEY = 'shorttail_guest_seconds'; // sessionStorage: muat ulang tidak menambah waktu, kunjungan baru mulai dari nol

function savedSeconds(): number {
  try {
    return Number(sessionStorage.getItem(KEY)) || 0;
  } catch {
    return 0;
  }
}

/** True bila waktu tamu habis. Hanya dihitung selagi `counting` dan halaman sedang dilihat. */
export function useGuestTimeUp(counting: boolean): boolean {
  const [timeUp, setTimeUp] = useState(() => savedSeconds() >= LIMIT_SECONDS);
  useEffect(() => {
    if (!counting || timeUp) return;
    let seconds = savedSeconds();
    const timer = setInterval(() => {
      if (document.hidden) return;
      seconds += 1;
      try {
        sessionStorage.setItem(KEY, String(seconds));
      } catch {
        // penyimpanan diblokir: waktu tetap dihitung selama halaman terbuka
      }
      if (seconds >= LIMIT_SECONDS) setTimeUp(true);
    }, 1000);
    return () => clearInterval(timer);
  }, [counting, timeUp]);
  return timeUp;
}
