# ShortTail.id — Status Implementasi

Dokumen ini mengikuti `doc/proses.md`. Blueprint: `doc/ShortTail_Unified_FullStack_Master_Prompt_V2_Updated.md`.

| Fase | Status | Catatan |
|---|---|---|
| 0 — Audit repo & database | READY FOR REVIEW | Folder kosong saat audit. Tidak ada project Supabase yang bisa diakses dari akun ini. |
| 1 — Foundation | READY FOR REVIEW | Fondasi berjalan. Typecheck dan build lulus. Lihat bagian Fase 1. |
| 2 — Database contract | APPROVED | Desain di `docs/phase2-database-contract.md`. Draf migrasi di `supabase/migrations/` (belum dijalankan). 33/33 uji lokal lulus. Audit skema live menunggu project Supabase dev. |
| 3 — Auth & RBAC | APPROVED (dengan catatan: undangan admin, login Google, dan isi modul dibawa ke fase berikutnya) | Uji nyata di project dev: master masuk dan melihat semua menu; supervisor dan staf masuk, menu mengikuti matriks permission (diverifikasi pemilik). Belum ada: undangan admin lewat Edge Function, login Google, modul isi (produk, pelanggan, audit). |
| 3 — Auth & RBAC (rincian sebelumnya) | Rencana di `docs/phase3-plan.md`. Migrasi 0100, 0150, 0200, 0300, 0400 sudah dijalankan di project dev (Success), dan verifikasi cocok: 5 kolom customer baru, 3 tabel keranjang, 6 fungsi, 26 policy, 0 kolom JSON. Sisi klien sudah dibuat: AuthProvider (`src/lib/auth.tsx`), guard `RequireAdmin`, halaman login admin, dan navigasi admin yang difilter permission. Build dan typecheck lolos. Browser: /admin dan /admin/produk diarahkan ke login tanpa error. Login nyata `master_admin` di project dev sudah diuji pemilik: masuk berhasil dan menu admin tampil. Perbaikan hydration: hanya / dan /pet yang di-hydrate. Hardening terverifikasi di dev: 0410 (EXECUTE handle_new_auth_user hanya postgres dan service_role), 0420 (profiles: UPDATE hanya display_name dan avatar_url untuk authenticated), 0430 (cabut UPDATE updated_at dari authenticated). Audit live lengkap (C–L): 0 kolom JSON, 0 duplikat telepon, 1 trigger di auth.users, tidak ada grant anon pada tabel privat. |
| 4 — Catalog, inventory, customer | APPROVED (dibawa ke fase berikutnya: uji akses customer, invalidasi cache, Excel, modul pet) | Pemilik menguji di browser: kategori, produk, varian, stok rendah, dan pelanggan berjalan tanpa error. Belum diuji: akses customer ke data sendiri (akun customer), invalidasi cache setelah perubahan, dan Excel (ditunda). | Migrasi `20261221000450_catalog_inventory_customers.sql` (DRAFT, uji pglite 40/40 lulus, BELUM dijalankan di dev). UI: `AdminCatalog.tsx` (kategori, produk, varian, stok, stok rendah) dan `AdminCustomers.tsx` (CRUD, cari, peninjauan duplikat). Stok dan harga hanya lewat RPC. Pet dan Excel belum dikerjakan (menunggu keputusan). |
| 5 — Store settings, payment, shipping | APPROVED | Migrasi `20261221000500_store_settings_shipping.sql` sudah dijalankan di dev (Success). Uji lokal 47/47 lulus. Pemilik menguji UI Pengaturan toko dan Pengiriman: OK. Keputusan: PIN kasir TIDAK diperlukan (dihapus dari cakupan). Penyimpanan media: bucket (migrasi 0510) dan Edge Function `process-media` sudah terpasang di dev; pemilik mengonfirmasi upload logo dan QRIS berhasil. Keputusan pemilik: foto dikecilkan di browser (logo 512 px, QRIS 1024 px) lalu dikonversi ke WebP di server (AVIF dibatalkan karena melewati batas CPU Edge Function); SVG disanitasi di server; MP4 untuk animasi. Sanitasi SVG dan deteksi tipe diuji di Node: lulus. |
| 6 — POS & siklus pesanan | APPROVED | Migrasi `20261221000600_orders_pos.sql` sudah dijalankan pemilik di dev (Success). Uji `scripts/db/orders-test.mjs` di Postgres lokal: 113/113 lulus (termasuk checkout bersamaan, klik ganda, edit selisih stok, rollback, izin). UI `AdminPos.tsx` dan `AdminOrders.tsx` diuji di browser terhadap database lokal (1280 dan 375 px). Alur di Supabase dev menunggu uji pemilik. |
| 7 — Struk, dokumen, packing | APPROVED | Migrasi `20261221000700_receipts_packing.sql` sudah dijalankan pemilik di dev (Success). Uji `scripts/db/orders-test.mjs` (Fase 6 dan 7): 153/153 lulus di Postgres lokal. Uji `scripts/documents-test.mjs` (pembagian halaman, masking, catatan, pelanggan sama): lulus. Cetak diuji lewat Edge terhadap database lokal: A4 210x297 dan termal 100x150, sampai 60 item, tidak ada yang terpotong. Belum diuji: alur dengan akun admin di Supabase dev, printer fisik, Safari/iPhone. |
| 7b — PPN & persetujuan diskon | APPROVED | Migrasi `20261221000800_tax_discount_approval.sql` sudah dijalankan pemilik di dev (Success). `scripts/db/orders-test.mjs`: 183/183 lulus di Postgres lokal. Alur kasir → supervisor → checkout → struk diuji di browser terhadap database lokal. |
| 8 — Reseller & konsinyasi | APPROVED | Migrasi `20261221000900_reseller_consignment.sql` sudah dijalankan pemilik di dev (Success). `scripts/db/consignment-test.mjs`: 143/143 lulus di Postgres lokal. Alur pendaftaran, harga khusus, komisi, kontrak, batch, Stock Balance, pelunasan, pembatalan, dan dokumen A4 diuji di browser terhadap database lokal. |
| 9.1 — Katalog & keranjang tamu | APPROVED | Migrasi `20261221001000_guest_cart.sql`, fungsi `guest-cart` (baru), dan `process-media` (diubah) sudah dipasang pemilik di dev. Diperiksa langsung di Supabase: anon ditolak dari tabel dan RPC keranjang; tambah, muat ulang, ganti varian, catatan, dan hapus berhasil di browser. Versi baru `process-media` belum bisa dipastikan tanpa login admin. Lokal: `scripts/db/guest-cart-test.mjs` 95/95, orders 183/183, konsinyasi 143/143. Fungsi asli dijalankan di Deno dan dipakai browser terhadap database lokal. |
| 9.2 — Login pelanggan & checkout | APPROVED | Migrasi `20261221001100_customer_checkout.sql` dan `guest-cart` versi baru (aksi `claim`) sudah dipasang pemilik di dev. Diperiksa langsung: anon ditolak dari semua RPC akun dan checkout, klaim tanpa login ditolak, konfirmasi email mati, keranjang tamu bertahan sampai layar masuk. Daftar sampai membuat pesanan dengan akun asli dicoba pemilik dan berhasil. Lokal: `scripts/db/web-checkout-test.mjs` 100/100, keranjang tamu 95/95, orders 183/183, konsinyasi 143/143, build lulus. Alur lengkap dicoba di browser terhadap database lokal dengan login tiruan. |
| 10 — Anabul, Lost & Found, Passport | APPROVED (pemilik meminta lanjut 2026-12-22) | Migrasi `20261221001200_pets.sql` dan versi baru `process-media` dipasang pemilik di dev. Diperiksa langsung: anon ditolak dari semua tabel dan RPC anabul, tag palsu dijawab kosong, `/anabul` terbuka dengan akun asli. Versi `process-media` di dev belum bisa dipastikan tanpa mengunggah foto. Uji lokal `scripts/db/pets-test.mjs` 83/83; web-checkout 100/100, keranjang tamu 95/95, orders 183/183, konsinyasi 143/143; build lulus. Alur pelanggan, admin, dan halaman publik dicoba di browser terhadap database lokal dengan fungsi foto asli. |
| 11 — Thank You Note & analytics | SKIPPED | Dilewati atas permintaan pemilik 2026-12-22. Halaman Thank You Note, pencatatan kunjungan, dasbor penjualan, dan ekspor Excel belum dibuat. |
| 12 — RBAC & keamanan | APPROVED | Disetujui pemilik 2026-12-22. Migrasi 1600 dan `guest-cart` baru terpasang di dev (Verify JWT dimatikan lagi), PR #8 di-merge, dicek dari luar. Laporan `docs/phase12-security-audit.md`. |
| 13 — Regresi & kesiapan rilis | APPROVED (2026-12-22) | Laporan `docs/phase13-release-readiness.md`. Semua uji lulus, build lulus, tampilan 22 halaman × 5 lebar bersih. H2 (batas IP lewat Vercel) terbukti gagal di live lalu diperbaiki: proxy `api/cart.ts` + `CART_PROXY_SECRET` di `guest-cart`, terpasang (PR #9) dan terbukti di live. Header keamanan (M1) ditambahkan di `vercel.json` (uji 102/102, 0 pelanggaran CSP lokal). Rekomendasi: NOT READY untuk produksi (tujuan produksi, SMTP, uji ponsel asli), READY sebagai demo `/mydemo`. Tidak ada deploy. |

## Fase 0 — Audit (read-only)

**VERIFIED**
- `mydemo` hanya berisi `.claude/`, `.agents/`, `_bmad/`, `_bmad-output/`, dan `skills-lock.json`. Tidak ada kode aplikasi.
- Bukan repositori git.
- Akun Supabase yang terhubung tidak mengembalikan project apa pun (`list_projects` kosong).
- Node 24, npm 11, Git 2.52, dan uv 0.14 tersedia.

**INFERRED**
- Tidak ada skema, migrasi, RLS, RPC, atau bucket. Semuanya harus dibuat dari awal di Fase 2.

**UNKNOWN**
- Apakah ada project Supabase ShortTail yang sudah berjalan di luar akun ini.

## Keputusan yang sudah dikonfirmasi

1. Stack: Vite + React 19 + TypeScript + Tailwind v4, dengan prerender untuk halaman publik.
2. Supabase: project dev baru (dibuat oleh pemilik).
3. Cakupan awal: Fase 0 dan Fase 1 saja.
4. SEO: meta tag, Open Graph, dan canonical per halaman.

5. Pemetaan role legacy: `owner` → `master_admin`, `cashier` → `staff_admin` (disetujui). `admin` lama belum diputuskan per akun.

## Keputusan Fase 6 (dipilih agen, menunggu konfirmasi pemilik)

- `orders.source`: `pos` dan `web` (WebStore tidak dicatat sebagai POS).
- Edit pesanan hanya saat `quot/unpaid`, `pending`, `paid`. Baris lama memakai harga saat pembelian; baris baru memakai harga sekarang.
- DP dan COD berstatus `pending`. Status `paid` dan `completed` ditolak selama ada sisa tagihan.
- Hapus pesanan butuh `orders.cancel`, dan `orders.refund` jika ada uang masuk.
- Diskon dan pajak: lihat keputusan pemilik di bawah (migrasi 0800).
- `Partial/Batch packed` diatur Fase 7, `konsinyasi` Fase 8.

## Keputusan Fase 7 (dipilih agen, menunggu konfirmasi pemilik)

- Struk publik (`/?receipt=<id>`, alias `e-receipt` dan `order_id`) menampilkan nama pelanggan, telepon tersamar, serta kota dan provinsi. Alamat jalan dan catatan tidak keluar dari server.
- Rekening dan QRIS hanya tampil selama masih ada tagihan. Setelah lunas, batal, atau retur keduanya hilang.
- Catatan pesanan tercetak di packing list, kecuali teks di dalam [kurung siku].
- Packing memakai izin `orders.update_status`. `Partial/Batch packed` ke `packed` hanya lewat batch.
- Kolom `status` di `packing_batches` (blueprint 3.6) tidak dibuat karena belum ada alur yang memakainya.

## Keputusan pemilik: PPN dan diskon (dikonfirmasi)

- PPN 11% ditambahkan di atas harga barang setelah diskon. Ongkir dan biaya COD tidak dikenai.
- Tarif PPN disalin ke pesanan; pesanan sebelum migrasi 0800 tetap tanpa PPN, juga saat diubah.
- Total diskon di atas 20% perlu persetujuan pemegang izin `orders.approve_discount`. Batas bisa diubah di Pengaturan toko.
- Pilihan agen: persetujuan berlaku 12 jam, sekali pakai, hanya untuk kasir yang meminta dan nilai barang yang sama.

## Keputusan pemilik: konsinyasi (dikonfirmasi)

- Setoran konsinyasi tidak dikenai PPN.
- Komisi khusus persen dihitung dari harga eceran, lalu dikurangkan dari setoran.
- Harga khusus reseller hanya berlaku di konsinyasi, tidak di Kasir.

## Keputusan Fase 8 (dipilih agen, menunggu konfirmasi pemilik)

- Stok gudang berkurang saat barang dititipkan. Retur mengembalikannya, kecuali ditandai tidak layak jual.
- Komisi rupiah dihitung per pcs. Komisi tidak boleh melebihi nilai setor barangnya.
- Kontrak selesai jika barang habis dan semua setoran lunas.
- Izin: `resellers.manage` untuk kontrak, batch, retur, harga; `consignment.settle` untuk setoran, pembayaran, pembatalan.
- Batas diskon 20% di Kasir tidak berlaku untuk diskon konsinyasi.
- Konsinyasi tidak membuat baris di tabel `orders`; status pesanan `konsinyasi` tidak dipakai. Laporan Fase 10 harus menjumlahkan `consignment_sales`.
- Email pemberitahuan pendaftar lewat FormSubmit (blueprint) tidak dibuat karena mengirim data pribadi ke pihak ketiga. Pendaftar muncul di admin dan bisa mengirim WhatsApp.
- Ketentuan di dokumen perjanjian adalah draf (`TERMS` di `src/pages/ConsignmentPage.tsx`).

## Keputusan Fase 9.1

Dikonfirmasi pemilik: hosting Vercel; foto dan deskripsi produk ditambahkan di admin sekarang.

Dipilih agen, menunggu konfirmasi pemilik:

- Token tamu ada di cookie `__Host-st_visitor` (HttpOnly, Secure, SameSite=Lax). Database hanya menyimpan hash. `/api/cart` diteruskan ke Edge Function oleh `vercel.json` dan proxy Vite.
- Data tamu dibuat saat barang pertama ditambahkan, bukan saat pertama membuka toko, supaya bot dan pengunjung lewat tidak memenuhi database.
- Keranjang tamu berlaku 30 hari sejak kunjungan terakhir, dihapus 7 hari setelahnya. Pembersihan berjalan saat ada tamu baru, tanpa penjadwal.
- Keranjang tidak memesan stok. Paling banyak 50 jenis barang, catatan 500 huruf.
- "Jadi Reseller" membuka halaman `/reseller`, bukan jendela. Footer baru berisi satu tautan; Thank You Note menyusul setelah halamannya ada.

Belum diverifikasi: cookie lewat Vercel yang asli (lewat Supabase dan proxy lokal sudah), unggah foto dengan akun admin asli, Safari/iPhone. Belum ada pembatas jumlah permintaan ke `/api/cart`.

## Keputusan Fase 9.2

Dikonfirmasi pemilik: kirim kurir dan ambil di toko; tanpa konfirmasi email; pesanan web yang belum dibayar dibatalkan admin secara manual.

Dipilih agen, menunggu konfirmasi pemilik:

- Nomor WhatsApp yang sudah ada di data lama tidak disambungkan otomatis. Pelanggan baru dibuat terpisah, dan admin melihatnya di daftar duplikat.
- Paling banyak 5 pesanan web yang belum dibayar per pelanggan, supaya stok tidak tertahan tanpa batas.
- COD hanya untuk pengiriman kurir. Pesanan web berstatus `pending`.
- Provinsi dan kota pada pesanan mengikuti tujuan ongkir yang dipilih.
- Barang yang sama dijumlahkan saat keranjang digabung. Kelebihan stok ditandai, tidak dipotong.
- Tombol Google hanya muncul jika Google aktif di Supabase.

Belum diverifikasi: login Google, email reset kata sandi (butuh SMTP), Safari/iPhone, cookie lewat Vercel. Tautan Thank You Note setelah pesanan menyusul karena halamannya belum ada.

## Keputusan Fase 10

Dikonfirmasi pemilik: setiap pelanggan boleh mengisi profil anabul tanpa batas jumlah (perlu ditinjau lagi); hanya admin yang mengaktifkan Lost & Found dan Passport; nomor HP pemilik tampil penuh di halaman publik; belum ada tag lama; domain QR belum pasti.

Dipilih agen, menunggu konfirmasi pemilik:

- Alamat publik `/t/<token>` dan `/p/<token>`, bukan `?page=tag&cust=...` seperti di blueprint, supaya id pelanggan atau nomor HP tidak ada di QR.
- Unduh QR terkunci sampai `VITE_QR_BASE_URL` diisi domain final. QR hanya ada di halaman admin; pelanggan melihat tombol "Lihat halaman".
- Mematikan fitur tidak mengubah token. Token hanya berubah lewat "Ganti tautan" dengan alasan, dan tercatat di audit.
- Catatan khusus, catatan vaksin, serta nama klinik di riwayat vaksin dan medis tidak tampil publik.
- Pelanggan tidak bisa menghapus anabul yang sudah punya tautan.
- Permintaan pemilik: matriks permission dikelompokkan sesuai sidebar (`src/lib/adminModules.ts`) dengan pilihan akses per kelompok (Tanpa akses, Lihat saja, Kelola, Penuh). Izin sensitif hanya ada di Penuh dan selalu minta konfirmasi. Tanpa perubahan database.
- Permintaan pemilik 2026-12-22: tiap anabul hanya satu fitur aktif (Lost & Found ATAU Passport) dan satu tautan permanen `/t/<token>`; mengganti fitur tidak mengganti tautan. Migrasi `20261221001500_pet_single_link.sql`: anabul lama dengan dua tautan disatukan, token kedua disimpan di `pet_link_aliases` sehingga QR lama tetap terbuka; `/p/<token>` lama tetap berfungsi. Uji `pets-test.mjs` 102/102. BELUM dijalankan di dev.
- Permintaan pemilik 2026-12-22: tampilan baru "Aurora Krem Emas" untuk admin, halaman pelanggan, dan halaman hasil pindai QR (spec `docs/superpowers/specs/2026-12-22-aurora-krem-emas-design.md`). Penyimpangan dari blueprint 1.3: gaya sketsa/komik dan font Fredoka diganti latar krem dengan cahaya hijau-emas, kartu putih bergaris emas, tombol 48 px berjarak 8 px, skala jarak 8/16/24, padding kartu sama di semua sisi. Branded loader (cincin hijau-emas dengan logo toko atau "ST") untuk proses memuat, putaran kecil di tombol yang sedang memproses. Dokumen cetak tetap putih-hitam. Pemeriksa gaya `node scripts/ui-check.mjs` harus 0 pelanggaran.
- Keputusan pemilik 2026-12-22: QR dicetak dengan alamat `https://shorttail.id/t/...` dan `/p/...` (tanpa /mydemo). Selama demo, `vercel.json` situs lama mengarahkan `/t/*` dan `/p/*` ke `/mydemo/...`. Jika aplikasi pindah ke alamat utama, hapus arahan itu; QR yang sudah dicetak tetap berlaku.
- Permintaan pemilik: demo berjalan di shorttail.id/mydemo, terpisah dari situs lama. Awalan alamat diatur `VITE_BASE_PATH` (di `vercel.json`: `/mydemo`, noindex); di komputer lokal kosong. Untuk `<a href>` dan `window.location` pakai `appPath()` dari `src/seo/site.ts`. Hosting: proyek Vercel kedua (Root Directory `mydemo`), dan situs lama meneruskan `/mydemo`. Diuji dengan server tiruan; belum di Vercel sungguhan.
- Permintaan pemilik: menu Self-Service Shop dihapus dari toko (menggantikan blueprint 6.3). Pelanggan membuka anabulnya dari Akun → Anabul saya.
- Permintaan pemilik: role Supervisor, Staff Kasir, Staff Anabul, Staff Admin, dan pengelolaan admin (tambah, ubah, nonaktifkan, hapus) khusus Master Admin. Ini menggantikan aturan blueprint "tiga role tetap". Migrasi `20261221001400_admin_users.sql` dan Edge Function baru `manage-admin`; terpasang di dev 2026-12-21 (dicek dari luar: RPC baru ada dan menolak anon, `admin_list_admins` sudah tidak ada, fungsi menolak tanpa login). Alur dengan akun Master asli belum diuji. Uji `scripts/db/admin-users-test.mjs` 59/59. Undangan memakai tautan sekali pakai yang dikirim Master Admin sendiri (tanpa SMTP). Hapus = cabut akses admin; akun login tetap ada.
- Permintaan pemilik: pengaturan Lost & Found dan Passport hanya ada di admin. Migrasi `20261221001300_pet_settings_admin_only.sql` menguncinya di database; menurut pemilik sudah dijalankan di dev 2026-12-21, belum terbukti dari luar (trigger tidak terlihat lewat API).

Belum diverifikasi: unggah foto dan aktivasi fitur di Supabase dev, lokasi dan WhatsApp di iPhone/Android asli, header Vercel. File foto tidak ikut terhapus saat anabul dihapus.

## Keputusan yang belum dikonfirmasi

- JSON-LD (Product, Organization, LocalBusiness), `sitemap.xml`, `robots.txt`, dan `llms.txt` untuk GEO belum dipilih. Belum dikerjakan.
- Hosting dan konfigurasi fallback SPA belum ditentukan.
- Domain final `VITE_SITE_URL` belum ditentukan.

## Fase 1 — Foundation (yang dibangun)

- Routing tiga permukaan: `/` (WebStore), `/pet` (pet portal), `/admin` (noindex, tidak di-prerender), dan 404.
- Prerender statis untuk `/` dan `/pet` lewat `scripts/prerender.mjs` dan `src/entry-server.tsx`.
- Komponen SEO `src/seo/Seo.tsx`: title, description, canonical, robots, Open Graph, dan Twitter card.
- Satu Supabase client di `src/lib/supabase.ts`. Hanya anon key yang boleh masuk browser.
- Satu cache engine di `src/lib/cache.ts`: TTL, deduplikasi request, dan invalidasi per prefix.
- Helper di `src/lib/format.ts`: normalisasi nomor ke 628, masking, format Rupiah dan tanggal.
- Token desain tiga identitas (Admin, WebStore, Pet) di `src/index.css`, dengan `prefers-reduced-motion` dan style print.
- Placeholder tipe domain di `src/types/domain.ts`. Tipe database menunggu Fase 2.

### Bukti

| Pemeriksaan | Hasil |
|---|---|
| `npm run build` (typecheck, build client, build SSR, prerender) | Lulus |
| Prerender `/` dan `/pet` | Title, description, canonical, dan robots ada di `<head>`. Konten h1 ada di HTML statis. |
| Browser di preview produksi (1024 px) | Title tunggal. Tidak ada meta duplikat. `lang="id"`. |
| Browser di 375 px (mobile) | Konten tampil, tidak ada scroll horizontal. |

### Belum diverifikasi

- Lint: belum ada konfigurasi ESLint di proyek. Tidak dijalankan.
- Unit test: belum ada.
- `/admin` noindex: berdasarkan kode, belum diuji di browser.
- Hosting produksi dan SPA fallback: belum diuji.
- Supabase: client dibuat hanya jika env terisi. Belum ada koneksi nyata.

## Langkah berikutnya

1. Isi `.env.local` dari `.env.example` setelah project Supabase dev dibuat.
2. Review Fase 0 dan Fase 1, lalu setujui atau minta revisi.
3. Jika disetujui, lanjut Fase 2 (desain database dan draf migrasi, belum dijalankan).
