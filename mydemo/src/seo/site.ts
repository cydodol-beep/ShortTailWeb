/** Awalan alamat saat aplikasi dipasang di bawah path, contoh "/mydemo". Kosong jika di alamat utama. */
export const BASE_PATH: string = import.meta.env.BASE_URL.replace(/\/$/, '');

/** Alamat dalam aplikasi untuk <a href> dan window.location. <Link> dan navigate sudah menambahkannya sendiri. */
export const appPath = (path: string) => BASE_PATH + path;

export const SITE_NAME = 'ShortTail.id';

// VITE_SITE_URL diisi di .env.local. Di build produksi, nilai ini harus URL publik final.
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined) ?? 'http://localhost:5173';
