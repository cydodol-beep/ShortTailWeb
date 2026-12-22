import { btnPrimary } from '../components/ui';
import { Seo } from '../seo/Seo';
import { appPath } from '../seo/site';

export function NotFound() {
  return (
    <main className="aurora flex min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
      <Seo title="Halaman tidak ditemukan" description="Halaman yang Anda cari tidak tersedia." path="/404" noindex />
      <p className="text-sm font-semibold text-green">404</p>
      <h1 className="text-2xl font-bold text-ink">Halaman tidak ditemukan</h1>
      <a href={appPath('/')} className={btnPrimary}>
        Kembali ke beranda
      </a>
    </main>
  );
}
