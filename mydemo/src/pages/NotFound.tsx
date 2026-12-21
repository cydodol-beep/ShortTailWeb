import { Seo } from '../seo/Seo';
import { appPath } from '../seo/site';

export function NotFound() {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-3 px-6 text-center">
      <Seo title="Halaman tidak ditemukan" description="Halaman yang Anda cari tidak tersedia." path="/404" noindex />
      <p className="text-sm font-semibold text-emerald-700">404</p>
      <h1 className="text-2xl font-bold text-slate-900">Halaman tidak ditemukan</h1>
      <a href={appPath('/')} className="mt-2 rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white hover:bg-emerald-700">
        Kembali ke beranda
      </a>
    </main>
  );
}
