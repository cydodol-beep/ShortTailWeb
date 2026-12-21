export const SITE_NAME = 'ShortTail.id';

// VITE_SITE_URL diisi di .env.local. Di build produksi, nilai ini harus URL publik final.
export const SITE_URL: string = (import.meta.env.VITE_SITE_URL as string | undefined) ?? 'http://localhost:5173';
