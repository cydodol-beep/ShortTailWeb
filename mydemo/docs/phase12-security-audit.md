# Fase 12 — Audit izin akses dan keamanan

Tanggal: 2026-12-22. Cakupan: semua migrasi `supabase/migrations` (0100–1500), tiga Edge Function, dan rute admin di aplikasi.

## Cara menguji

| Bukti | Jenis | Hasil |
|---|---|---|
| `scripts/db/security-audit-test.mjs`: semua migrasi di Postgres lokal, lalu setiap tabel, view, dan fungsi dicoba sebagai anon, pelanggan, admin aktif tanpa izin, dan admin nonaktif | otomatis | 764 lulus, 0 gagal |
| Uji per modul yang sudah ada (`rbac-rpc`, `admin-users`, `orders`, `consignment`, `guest-cart`, `web-checkout`, `pets`) | otomatis | dijalankan ulang, lihat bagian akhir |
| URL admin dibuka langsung sebagai kasir, pelanggan, dan tamu di browser (data tiruan lokal) | manual | sesuai harapan |
| Daftar file bucket `store-media` dibaca dengan kunci anon di Supabase dev | manual, hanya baca | **celah ditemukan** (T1) |
| Kebijakan bucket dan kode Edge Function | tinjauan kode | lihat tabel |

Tidak bisa diuji di sini: sesi admin di Supabase dev yang dinonaktifkan saat sedang login (diuji di lokal saja), dan Edge Function yang terpasang di dev (hanya kodenya yang ditinjau).

## Matriks per modul

Kolom: **Halaman** = penjaga di aplikasi (menu dan URL langsung). **Data** = RLS pada tabel saat dibaca, diubah, atau dihapus langsung lewat API. **RPC** = fungsi server menolak peran tanpa izin. **Audit** = aksi sensitif tercatat di `admin_audit_logs`.

| Modul | Izin halaman | Halaman | Data | RPC | Audit |
|---|---|---|---|---|---|
| Kasir | `pos.access` | PASS | PASS | PASS | PASS (pesanan, pembayaran, ongkir manual, persetujuan diskon) |
| Pesanan | `orders.view` | PASS | PASS | PASS | PASS (status, pembayaran, hapus, packing) |
| Produk | `products.view` | PASS | PASS | PASS | SEBAGIAN: harga dan hapus tercatat; tambah/ubah nama tidak (T3) |
| Kategori | `categories.view` | PASS | PASS | PASS | SEBAGIAN: hapus tercatat; tambah/ubah tidak (T3) |
| Stok rendah | `inventory.view` | PASS | PASS | PASS | PASS (penyesuaian stok) |
| Pengaturan toko | `store_settings.view` | PASS | PASS (dibaca publik, disengaja) | PASS | PASS (trigger) |
| Pengiriman | `shipping.view` | PASS | PASS | PASS | GAGAL: perubahan metode/tarif tidak tercatat (T3) |
| Konsinyasi & reseller | `resellers.view` | PASS | PASS | PASS | PASS |
| Pelanggan | `customers.view` | PASS | PASS | PASS | GAGAL: ubah/hapus pelanggan tidak tercatat (T3) |
| Anabul | `pets.view` | PASS | PASS | PASS | PASS (hapus, ganti tautan) |
| Admin & role | `admin_users.view` | PASS | PASS | PASS | PASS |
| Audit log | `audit_logs.view` | PASS | PASS | PASS | — |
| Cetak dokumen | izin dokumen | PASS (cek izin di halaman) | PASS | PASS | — |

## Skenario khusus

| Skenario | Hasil |
|---|---|
| Pelanggan menjadikan dirinya admin lewat tabel `admin_user_roles` | PASS (ditolak) |
| Admin tanpa izin memberi izin ke role-nya sendiri | PASS (ditolak) |
| Admin nonaktif mengaktifkan dirinya | PASS (ditolak) |
| Admin nonaktif memanggil RPC admin | PASS (40 fungsi admin menolak, sama dengan admin tanpa izin) |
| Mengubah role sendiri, menonaktifkan diri sendiri | PASS (`rbac-rpc-test`) |
| Master Admin terakhir diturunkan atau dinonaktifkan | PASS (`rbac-rpc-test`) |
| Pelanggan mengubah kolom role di profil | PASS (ditolak) |
| Pelanggan melihat data pelanggan, pesanan, anabul orang lain | PASS (hanya miliknya) |
| Pelanggan menghapus anabul yang sudah punya tag QR | PASS (ditolak) |
| Tamu membaca tabel privat mana pun | PASS (0 baris) |
| Halaman QR publik, struk publik, dokumen konsinyasi | PASS (lewat token/id acak, data pribadi disamarkan; `pets-test`, `orders-test`, `consignment-test`) |
| Keranjang tamu terpisah per tamu | PASS (`guest-cart-test`) |
| Semua tabel memakai RLS, tidak ada kolom JSON | PASS |
| Semua fungsi SECURITY DEFINER mengunci `search_path` | PASS |
| Edge Function `manage-admin` hanya Master Admin | PASS (tinjauan kode: token diperiksa, lalu `is_master_admin`) |
| Edge Function `process-media` | PASS (tinjauan kode: token, izin per target, path milik sendiri, foto anabul lewat `can_access_pet`) |
| Bucket `media-incoming` | PASS (hanya admin dengan `store_settings.update`) |
| Bucket `store-media`: daftar file | **GAGAL** (T1) |

## Fungsi yang sengaja terbuka untuk tamu

`public_pet`, `public_receipt`, `public_consignment_receipt`, `public_consignment_document`, `shipping_quote`, `is_qris_eligible`, `submit_reseller_registration`. Semua ditinjau: hanya membaca lewat token/id acak atau menerima pendaftaran reseller yang menunggu persetujuan.

## Temuan

| No | Tingkat | Temuan | Usulan perbaikan |
|---|---|---|---|
| T1 | Sedang | Siapa pun bisa **membuat daftar** semua file di bucket `store-media`, termasuk foto anabul yang halaman QR-nya belum aktif. Terkonfirmasi di Supabase dev: tamu melihat 3 file di `pet/`. | DIPERBAIKI (migrasi 1600): kebijakan `store_media_public_read` dihapus. Link foto tetap terbuka karena bucket publik. Perlu dicek ulang di dev setelah migrasi dijalankan. |
| T2 | Sedang | Keranjang tamu (`/api/cart`) bisa dibanjiri keranjang baru. Koreksi: pendaftaran reseller ternyata **sudah** dibatasi (30 per jam, nomor sama tidak dicatat dua kali); itu salah dilaporkan sebagai celah. | DIPERBAIKI: keranjang baru maksimal 20 per IP per 10 menit (`guest_rate_hit`, dipanggil fungsi `guest-cart`), dan total 300 tamu baru per 10 menit di database sebagai jaring pengaman. |
| T3 | Rendah | Audit log belum mencatat: ubah/hapus pelanggan, perubahan metode dan tarif pengiriman, tambah/ubah produk dan kategori (selain harga dan hapus). | DIPERBAIKI: trigger `audit_admin_change` pada `customers`, `shipping_methods`, `shipping_method_rates`, `products`, `categories`. Hanya mencatat bila pelakunya admin aktif; perubahan stok dan harga tidak dicatat dua kali. |
| T4 | Rendah | Pengaturan toko yang dibaca publik ikut memuat `discount_approval_percent` dan `updated_by`. | DIPERBAIKI: kedua kolom tidak bisa dibaca tamu dan pelanggan. Admin dengan izin pengaturan toko, kasir, atau pesanan membacanya lewat `admin_store_settings()`. Halaman Pengaturan toko, Kasir, dan cetak dokumen sudah memakai fungsi itu. |



## Uji yang dijalankan ulang (2026-12-22, Postgres lokal)

| Uji | Hasil |
|---|---|
| `security-audit-test.mjs` (baru, termasuk uji perbaikan T2–T4) | 815 lulus, 0 gagal |
| `orders-test.mjs` | 183 lulus |
| `consignment-test.mjs` | 143 lulus |
| `pets-test.mjs` | 102 lulus |
| `web-checkout-test.mjs` | 100 lulus |
| `guest-cart-test.mjs` | 97 lulus |
| `admin-users-test.mjs` | 59 lulus |
| `rls-test.mjs` (pglite) | 35/35 lulus |
| `rbac-rpc-test.mjs` (pglite) | semua lulus |

Catatan: `rls-test` dan `rbac-rpc-test` butuh paket `@electric-sql/pglite`, yang tidak terpasang di proyek; keduanya dijalankan dari salinan yang punya paket itu.

Pemeriksaan browser setelah perbaikan (data tiruan lokal): Pengaturan toko memuat dan menyimpan batas diskon (20 → 25, tercatat di audit); Kasir dan cetak packing jalan; 20 keranjang baru dari satu IP diterima, yang ke-21 ditolak (429), IP lain tetap bisa.
