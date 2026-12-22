// Logo toko untuk branded loader. Disimpan di perangkat agar loader bisa langsung tampil sebelum data toko dimuat.
const KEY = 'st_brand_logo';

export function getBrandLogo(): string | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function setBrandLogo(url: string | null): void {
  try {
    if (url) localStorage.setItem(KEY, url);
    else localStorage.removeItem(KEY);
  } catch {
    // Penyimpanan diblokir (mode privat): loader memakai monogram.
  }
}
