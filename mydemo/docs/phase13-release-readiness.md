# Fase 13: Regresi menyeluruh dan kesiapan rilis

Tanggal: 2026-12-22. Tidak ada fitur baru dan tidak ada deploy ke produksi di fase ini.

## Rekomendasi

**NOT READY untuk produksi (domain utama).**
**READY untuk tetap berjalan sebagai demo di `/mydemo`.**

Fungsi inti, keamanan data, dan tampilan lulus. Yang menahan rilis produksi bukan bug di aplikasi. Penahannya adalah keputusan dan pengaturan di luar kode yang belum ada:
- tujuan produksi (domain dan proyek Supabase)
- header keamanan
- verifikasi batas keranjang per IP di Vercel
- SMTP email
- uji di ponsel asli

Lihat daftar masalah di bawah.

## Kartu skor

| Area | Hasil | Bukti |
|---|---|---|
| Admin, RBAC, audit log | Lulus | rbac-rpc semua lulus, admin-users 59/0, security-audit 815/0, menu kasir terbatas (Fase 12) |
| Katalog dan stok | Lulus | orders 183/0; stok turun 996 → 995 setelah pesanan web |
| Pelanggan | Lulus | web-checkout 100/0, rls 35/35 |
| Pengaturan, pengiriman, pembayaran | Lulus | Pengaturan toko simpan dan muat ulang (Fase 12); ongkir dan PPN 11% tampil benar saat checkout |
| POS dan pesanan | Lulus | orders 183/0; pelunasan pesanan web di admin → status paid |
| Struk dan packing | Lulus | documents-test lulus; struk publik dengan nomor telepon disamarkan; cetak packing (Fase 12) |
| Reseller dan konsinyasi | Lulus | consignment 143/0 |
| Toko tamu, keranjang, login, checkout | Lulus | guest-cart 97/0; alur browser lengkap sampai WEB-20261222-0001; keranjang live jalan |
| Anabul, Lost & Found, Passport, QR | Lulus | pets 102/0; buat anabul → aktifkan Passport → halaman publik tampil untuk tamu; link tidak dikenal → "Tag tidak aktif" |
| Thank You dan analitik | **Tidak ada** | Fase 11 dilewati atas keputusan pemilik |
| RLS dan akses API langsung | Lulus | security-audit 815/0; uji dari luar di dev (T1, T2, T4 tertutup) |
| Tampilan 360–1440 px | Lulus (emulasi) | 22 halaman × 5 lebar, 0 meluber, 0 error |
| Keyboard, fokus, animasi | Lulus | garis fokus 3 px, fokus masuk jendela, Esc menutup, `prefers-reduced-motion` diatur |
| Build produksi | Lulus | `npm run build` exit 0 (typecheck termasuk) |
| Ketergantungan paket | Lulus | `npm audit --omit=dev`: 0 kerentanan |

## Masalah

### Critical
Tidak ada.

### High

**H1. Tujuan produksi belum ditentukan.**
Semua yang sudah diuji berjalan di Supabase dev (`rbuyffoffezmgilvawya`) dan di `/mydemo`. Seluruh `/mydemo` dikirim dengan header `X-Robots-Tag: noindex, nofollow`, dan itu memang disengaja untuk demo. Sebelum rilis, pemilik perlu memutuskan:
- domain akhir (root `www.shorttail.id` atau tetap `/mydemo`)
- apakah memakai proyek Supabase baru untuk produksi, atau proyek dev ini dijadikan produksi
- nasib situs lama yang sekarang ikut ter-deploy dari `main`

**H2. Batas 20 keranjang baru per IP tidak bekerja lewat situs (TERBUKTI 2026-12-22 07:58 WIB).**
Uji dilakukan dengan persetujuan pemilik:
- Lewat `www.shorttail.id/mydemo/api/cart`: 22 keranjang baru dari satu jaringan, semuanya diterima.
- Langsung ke fungsi Supabase: 20 diterima, yang ke-21 ditolak (429).

Jadi logika fungsinya benar, tetapi IP pengunjung asli tidak sampai ke fungsi saat lewat rewrite Vercel. Penahan yang tersisa hanya batas total di database: 300 tamu baru per 10 menit. Satu orang yang berniat jahat bisa menghabiskan kuota itu, dan selama 10 menit toko tidak bisa membuat keranjang baru.

Pemalsuan IP saat memanggil fungsi langsung sudah dicoba dan tidak berhasil. Dengan header `X-Forwarded-For` atau `X-Real-IP` palsu, permintaan tetap ditolak (429).

**DIPERBAIKI dan TERPASANG (PR #9, 2026-12-22):**
- Proxy Vercel baru di `api/cart.ts` menggantikan rewrite langsung. Proxy membaca IP pengunjung, lalu meneruskannya ke Supabase dalam header `x-shorttail-client-ip` bersama kunci `x-shorttail-proxy-key`.
- `guest-cart` hanya mempercayai IP itu bila kuncinya sama dengan `CART_PROXY_SECRET` (minimal 32 karakter). Kalau kuncinya tidak cocok, fungsi memakai `x-forwarded-for` dari gateway Supabase seperti sebelumnya.
- Kalau kunci belum diisi di Vercel, keranjang tetap jalan, hanya batas per IP yang belum aktif.

Bukti:
- `scripts/cart-proxy-test.mjs` 25/25, gagal dulu sebelum proxy dibuat.
- Uji ujung ke ujung lokal (proxy → guest-cart → Postgres) 8/8, gagal 4 pada fungsi lama:
  - 20 diterima dan yang ke-21 ditolak
  - IP lain tetap bisa
  - IP palsu dengan kunci salah diabaikan
  - cookie keranjang tetap jalan
- guest-cart 97/97, `deno check` lulus, tsc pada proxy lulus, build lulus.
- **Uji live setelah pemasangan (16:01 WIB):** lewat situs 20 keranjang diterima, yang ke-21 dan ke-22 ditolak (429 "Terlalu banyak keranjang baru dari jaringan ini"). Header `X-Forwarded-For` atau `X-Real-IP` palsu lewat situs tetap ditolak. Jawaban keranjang kini lewat proxy Vercel, tanpa header Supabase. Belum dicek dari jaringan kedua di live; di lokal sudah terbukti.

### Medium

**M1. Header keamanan. DIPERBAIKI dan TERPASANG (PR #10, 2026-12-22).**
`vercel.json` sekarang mengirim header berikut ke semua halaman:
- `Content-Security-Policy`: skrip hanya dari situs sendiri; koneksi ke `*.supabase.co` dan Google Fonts; gambar dari `https:`, `data:`, dan `blob:`; `frame-ancestors 'self'`; `object-src 'none'`
- `X-Frame-Options: SAMEORIGIN`
- `X-Content-Type-Options: nosniff`
- `Referrer-Policy: strict-origin-when-cross-origin` (halaman QR `/t/` dan `/p/` tetap `no-referrer`)
- `Permissions-Policy`: kamera, mikrofon, pembayaran, dan USB mati; GPS hanya untuk situs sendiri

Bukti:
- `scripts/vercel-headers-test.mjs` 102/102, gagal 93 sebelum header ditambahkan.
- Di situs lokal dengan header yang sama, pelanggaran CSP ditampung lewat `report-uri`. Hasilnya **0 pelanggaran** pada:
  - 30 kunjungan halaman (tamu, pelanggan, admin, cetak packing dan struk, lebar 360 dan 1024)
  - pembuatan PDF struk
  - login Google pulang-pergi
- Skrip inline yang sengaja disisipkan diblokir dan dilaporkan.

- **Live (www.shorttail.id/mydemo):** kelima header terkirim di halaman toko, admin, dan QR; halaman QR tetap `no-referrer`. Pendengar pelanggaran CSP di halaman menangkap skrip uji, lalu mencatat **0 pelanggaran** saat berpindah ke 9 halaman (toko, pet, reseller, Lost & Found, Passport, Anabul Saya, login admin, 404, checkout). Produk dari Supabase dan font Google termuat, dan keranjang lewat proxy menjawab 200.

Catatan:
- Gambar dari host `https:` mana pun diizinkan, untuk berjaga-jaga bila data lama memakai host lain.
- Toolbar Vercel di deployment Preview akan terblokir CSP. Ini tidak berpengaruh ke situs.

**M2. SMTP email belum diatur.**
Email undangan admin, reset kata sandi, dan konfirmasi akun masih memakai pengirim bawaan Supabase. Pengirim itu dibatasi sangat ketat dan tidak cocok untuk produksi.

**M3. Belum diuji di iPhone (Safari) dan ponsel Android (Chrome) asli.**
Yang diuji baru emulasi Chromium.

### Low

**L1. Kebutuhan GEO dan SEO lanjutan belum ada.**
Belum ada `robots.txt`, `sitemap.xml`, data terstruktur JSON-LD, `og:image`, maupun `llms.txt`. Di `/mydemo`, keempat file itu dijawab dengan halaman aplikasi. Butir ini sudah tercatat sebagai pekerjaan susulan sejak awal. Master prompt hanya mewajibkan judul, deskripsi meta, dan favicon SVG, dan ketiganya sudah ada.

**L2. Alamat yang tidak ada dijawab HTTP 200 (soft 404).**
Halaman tetap menampilkan "Halaman tidak ditemukan" dan diberi `noindex`.

**L3. `theme-color` di `index.html` masih hijau zamrud lama (#059669).**
Warna itu tidak cocok dengan palet Aurora Krem Emas. Ini hanya kosmetik, terlihat di bilah alamat ponsel.

**L4. Proyek tidak punya lint (ESLint).**
Yang dijalankan hanya typecheck dan ui-check.

**L5. Pekerjaan susulan yang sudah tercatat:**
- impor Excel
- file foto ikut terhapus saat anabul dihapus (saat ini fotonya tertinggal di storage)
- uji unggah foto dan login admin asli di `/mydemo` oleh pemilik

## Bukti uji

### Otomatis (dijalankan hari ini, semuanya terhadap migrasi terbaru)

| Uji | Hasil |
|---|---|
| security-audit | 815 lulus, 0 gagal |
| orders | 183 lulus |
| consignment | 143 lulus |
| pets | 102 lulus |
| web-checkout | 100 lulus |
| guest-cart | 97 lulus |
| admin-users | 59 lulus (port cadangan 55451) |
| rls | 35/35 |
| rbac-rpc | semua lulus |
| documents-test | lulus |
| ui-check | 0 pelanggaran di 45 berkas |
| `npm run build` (typecheck + build + prerender) | exit 0 |
| `npm audit --omit=dev` | 0 kerentanan |

### Manual (browser, data tiruan lokal)

- **Tamu:** tambah barang → keranjang → checkout minta login → masuk sebagai pelanggan → keranjang ikut pindah ke akun → transfer bank → pesanan WEB-20261222-0001 dibuat, nomor rekening tampil → struk publik.
- **Admin:** pesanan muncul → pelunasan Rp 21.544 → status paid.
- **Anabul:** admin tambah anabul untuk pelanggan → aktifkan Passport → halaman publik terbuka untuk tamu dengan tombol WhatsApp. Link acak menampilkan "Tag tidak aktif".
- **Tampilan:** 22 halaman (8 publik, 1 pelanggan, 13 admin) di 360, 390, 768, 1024, dan 1440 px. Tidak ada yang meluber, semua judul halaman benar. Keranjang dan checkout di 375 px pas di layar.
- **Keyboard:** Tab menampilkan garis fokus, fokus masuk ke jendela keranjang, dan Esc menutupnya.

### Live (www.shorttail.id dan Supabase dev, dicek dari luar)

- PR #8 sudah di-merge; situs memakai kode Fase 12.
- T1: daftar foto `pet/` kosong untuk tamu, dan link foto produk tetap terbuka.
- T4: tamu ditolak membaca batas diskon dan `admin_store_settings`; nama toko tetap terbaca.
- T2: `guest_rate_hit` menolak tamu. Keranjang live bisa menambah barang dan isinya tetap ada setelah dimuat ulang.
- Halaman publik memiliki judul, deskripsi, dan canonical. Halaman admin dan 404 diberi `noindex`. HSTS aktif.

### Tidak bisa diuji

- Safari iOS dan Chrome Android di perangkat asli.
- Batas keranjang per IP melalui Vercel (H2, perlu persetujuan).
- Pengiriman email nyata (SMTP).
- Pratinjau cetak kertas fisik.

## Status migrasi (Supabase dev)

Ke-23 migrasi di `supabase/migrations/` terpasang di dev. Untuk tiap migrasi, satu tabel atau fungsinya dicek dengan kunci publik; semuanya menjawab "ada" atau "akses ditolak". Ada dua pengecualian yang memang wajar:
- `admin_list_admins` sengaja dihapus oleh migrasi 1400.
- `pet_settings_admin_only` adalah fungsi trigger yang memang tidak pernah dibuka lewat API.

Migrasi 1600 sudah diverifikasi langsung dari luar.

## Daftar periksa pemasangan produksi

1. Putuskan H1: domain, proyek Supabase, dan situs lama.
2. **Cadangkan** database tujuan, lihat bagian berikut.
3. Jalankan ke-23 migrasi berurutan menurut nama file di SQL Editor. Semuanya aman dijalankan ulang.
4. Isi rahasia `CART_PROXY_SECRET` (sama persis, minimal 32 karakter) di Supabase Edge Function Secrets dan di Vercel Environment Variables. Lalu pasang ketiga Edge Function: `guest-cart` (Verify JWT **mati**), `manage-admin`, dan `process-media`.
5. Atur Auth:
   - Site URL dan Redirect URL ke domain akhir
   - Google OAuth (client ID dan secret dimasukkan sendiri oleh pemilik)
   - SMTP (M2)
6. Buat bucket storage lewat migrasi `store_media_buckets` dan pastikan tidak bisa didaftar isinya oleh tamu.
7. Buat akun Master Admin pertama.
8. Atur Vercel:
   - variabel build (lihat bagian variabel lingkungan)
   - proxy `api/cart.ts` membaca URL Supabase dari `VITE_SUPABASE_URL` atau `SUPABASE_URL`, jadi tidak perlu diubah
   - hapus header `noindex` global
9. Jalankan uji H2, lalu ulangi alur tamu → checkout → admin di domain akhir.
10. Pantau log Supabase dan Vercel 24 jam pertama.

## Cadangan dan rencana mundur

**Sebelum pasang:**
- Unduh cadangan database dengan `supabase db dump` (skema dan data), atau pakai backup harian Supabase bila paketnya menyediakan.
- Catat deployment Vercel yang sedang aktif.

**Bila aplikasi bermasalah:**
- Di Vercel, buka Deployments → deployment sebelumnya → **Instant Rollback**. Situs kembali dalam hitungan detik tanpa build ulang.

**Bila migrasi bermasalah:**
- Semua migrasi menambah (additive) dan aman dijalankan ulang.
- Untuk membatalkan perubahan data, pulihkan dari cadangan.
- Jangan menghapus kolom atau tabel dengan tangan.

**Bila Edge Function bermasalah:**
- Pasang ulang versi sebelumnya dari commit terakhir yang baik.
- Pastikan Verify JWT `guest-cart` tetap mati.

## Variabel lingkungan (nama saja, tanpa nilai)

| Tempat | Nama | Catatan |
|---|---|---|
| Vercel build | `VITE_SUPABASE_URL` | URL proyek Supabase |
| Vercel build | `VITE_SUPABASE_ANON_KEY` | kunci publik (anon) saja |
| Vercel build | `VITE_BASE_PATH` | `/mydemo` atau kosong untuk root |
| Vercel build | `VITE_SITE_URL` | untuk canonical dan og:url |
| Vercel build | `VITE_QR_BASE_URL` | domain QR final; QR tercetak tidak bisa diubah |
| Vercel (runtime, BUKAN `VITE_`) | `CART_PROXY_SECRET` | kunci acak minimal 32 karakter, sama dengan di Supabase |
| Edge Function | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY` | diisi otomatis oleh Supabase; kunci service role tidak pernah ke browser |
| Edge Function `guest-cart` | `CART_PROXY_SECRET` | diisi pemilik di Edge Function Secrets |
| Supabase Auth | Google client ID dan secret, kredensial SMTP | diisi pemilik di dashboard |

`.env.local` tidak ikut ke repo publik.

## Batasan

- Fase 11 (Thank You Note dan analitik pengunjung) dilewati atas keputusan pemilik. Bagian itu belum ada di aplikasi.
- Uji database memakai Postgres lokal (embedded-postgres dan pglite) dengan semua migrasi, bukan Supabase asli. Uji di dev dilakukan dari luar dengan kunci publik.
- Uji tampilan memakai emulasi lebar layar di Chromium.
