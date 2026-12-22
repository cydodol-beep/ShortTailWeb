# Poles halaman depan toko dan admin (Aurora, opsi B)

Tanggal: 2026-12-22. Status: menunggu persetujuan pemilik.

## Tujuan dan alasan

Demo `/mydemo` masih terasa generik di dua tempat yang paling sering dilihat:

- **Halaman depan toko.** Isinya hanya kisi produk. Pengunjung tidak diberi tahu apa yang membuat ShortTail beda, yaitu nametag ber-QR dan Paspor Anabul.
- **Admin.** Beranda kosong ("Ringkasan admin akan ditambahkan…"). Sidebar berisi 13 menu tanpa ikon dan tanpa kelompok, dan berhenti di tengah layar. Di ponsel, kepala halaman memakan hampir separuh layar.

Pemilik memilih untuk tetap memakai gaya **Aurora Krem Emas** dan memolesnya. Perubahan yang dipilih adalah **opsi B**: perbaikan, ditambah isi baru di dua tempat itu.

## Sasaran

1. **Halaman depan:**
   - Ada pembuka singkat yang menjelaskan nametag QR dan Paspor Anabul, dengan satu tombol utama ke daftar produk.
   - Kolom cari diperbaiki, karena ikonnya menimpa teks.
   - Kartu produk tingginya rata.
2. **Sidebar admin:**
   - Dikelompokkan dengan ikon.
   - Tingginya penuh di layar lebar.
   - Kepala halaman di ponsel cukup satu baris.
3. **Beranda admin** berisi ringkasan nyata dari data yang sudah ada. Setiap blok hanya tampil untuk admin yang punya izinnya.
4. Lolos pemeriksaan Web Interface Guidelines (skill `web-design-guidelines`) untuk semua berkas yang disentuh.

## Bukan sasaran

- Tidak ada perubahan database, migrasi, RLS, atau Edge Function.
- Halaman lain tidak ikut diubah: checkout, akun, keranjang, 12 halaman modul admin, halaman QR, dan dokumen cetak.
- Palet, font, skala jarak 8/16/24, dan aturan `ui-check` tetap.
  - Angka, SKU, dan ID tetap memakai JetBrains Mono sesuai spec Aurora.
- Tidak ada paket baru dan tidak ada animasi baru.

## Yang tidak boleh terjadi

- Alur yang sudah lulus uji jadi rusak: tamu → keranjang → checkout, kasir, login admin.
- Menu atau angka tampil untuk admin yang tidak punya izinnya. Penyaringan tampilan hanya untuk kenyamanan; database tetap menjadi penjaga.
- Teks h1 dan meta halaman depan hilang dari HTML prerender, sehingga SEO turun.
- Halaman meluber ke samping di 360–1440 px.
- Klaim fitur yang tidak benar di teks pembuka.

## Pendekatan yang ditimbang

| Opsi | Isi | Untung dan rugi |
|---|---|---|
| A. Poles saja | Perbaiki cacat dan rapikan jarak, tanpa isi baru | Paling aman, tetapi halaman depan dan Beranda tetap kosong makna |
| **B. Poles dan isi (dipilih)** | A ditambah pembuka toko, sidebar berkelompok, dan Beranda berisi ringkasan | Menyelesaikan kesan generik di dua tempat paling terlihat. Risiko terbatas pada dua halaman. Tanpa perubahan database |
| C. Rombak semua halaman | Ke-13 halaman admin dan semua layar toko | Risiko regresi tinggi dan tinjauan panjang |

## Rancangan

### 1. Halaman depan (`StorefrontHome.tsx`, `components/store/products.tsx`)

Sketsa di layar lebar:

```
[ header hijau: logo · Jadi Reseller · Tanya WA · Masuk · Keranjang ]
[ kolom cari ]

  Nametag ber-QR untuk anabul Anda          ┌──────────────┐
  Saat anabul hilang, penemunya cukup        │  ilustrasi   │
  memindai tag untuk menghubungi Anda.       │  tag + QR    │
  [ Lihat produk ]                           └──────────────┘

  Semua Produk · Aksesori · Nametag
  [kartu] [kartu] [kartu] [kartu]
```

**Pembuka (hero) yang ringkas:**
- Teks di kiri. Ilustrasi tag bulat ber-QR di kanan, dibuat sendiri dalam SVG inline sebagai hiasan (`aria-hidden`).
- Di ponsel, ilustrasi pindah ke bawah dan mengecil. Tinggi pembuka paling banyak sekitar 60% layar ponsel, supaya produk pertama sudah terintip.

**Draf teks (pemilik boleh mengubah):**
- h1: "Nametag ber-QR untuk anabul Anda"
- Kalimat: "Saat anabul hilang, penemunya cukup memindai tag untuk menghubungi Anda. Data vaksin juga bisa disimpan di Paspor Anabul."
- Tombol: "Lihat produk". Tombol ini menggulir ke daftar produk dengan `scroll-behavior` yang menghormati reduced-motion.

Kedua klaim itu fitur yang sudah ada: Lost & Found dengan WhatsApp pemilik, dan Passport dengan riwayat vaksin.

**Judul dan deskripsi SEO:**
- Judul lama "Nametag, paspor, dan perlengkapan anabul" turun menjadi h2 di atas daftar produk.
- Meta title dan description tetap.

**Kolom cari:**
- Ikon dan input disusun dalam satu baris flex di dalam satu wadah membulat, jadi teks tidak lagi tertimpa.
- Cara ini juga mematuhi aturan jarak `ui-check`.

**Kartu produk:**
- Baris badge, nama (2 baris), dan SKU diberi tinggi tetap, sehingga harga dan tombol sejajar di semua kartu.
- Tanpa perubahan perilaku.

### 2. Kerangka admin (`AdminShell.tsx`, `lib/adminModules.ts`)

**Kelompok menu.** `MODULES` diberi kolom `group`, dan urutannya disusun per kelompok:

| Kelompok | Menu |
|---|---|
| Penjualan | Kasir, Pesanan, Konsinyasi |
| Katalog | Produk, Kategori, Stok rendah |
| Pelanggan | Pelanggan, Anabul |
| Pengaturan | Pengaturan toko, Pengiriman, Admin & role, Audit log |

- Matriks izin ikut urutan baru ini (memakai `MODULES` yang sama), jadi sidebar dan matriks tetap sama.
- Kelompok tanpa menu yang terlihat tidak ditampilkan.

**Sidebar di layar lebar:**
- Tinggi penuh dan lengket (sticky).
- Judul kelompok kecil, lalu menu dengan ikon garis satu warna (SVG inline, tanpa paket baru).
- Menu aktif tetap berlatar gradasi hijau.

**Ponsel:**
- Kepala halaman satu baris berisi logo "ST", tombol Persetujuan diskon dalam bentuk ikon dengan label untuk pembaca layar dan jumlah di badge, inisial akun, dan tombol Keluar berupa ikon.
- Nama, role, dan email disembunyikan di bawah 768 px.
- Menu tetap berupa deretan geser horizontal, kini dengan ikon.

### 3. Beranda admin (komponen `Overview` baru, di berkas sendiri)

```
Beranda                                  Selasa, 22 Desember 2026

[ Pesanan hari ini ]  [ Belum lunas ]  [ Stok rendah ]
   12                     3               5 barang
   lihat pesanan →        lihat →         · Nametag Klasik (2)
                                          · Pita (0) …
[ Buka Kasir ]  [ Produk ]  [ Pelanggan ]
```

| Blok | Sumber data | Tampil jika |
|---|---|---|
| Pesanan hari ini | `order_status_counts(p_from = awal hari WIB, p_to = awal besok)`, dijumlahkan | `orders.view` |
| Belum lunas | `order_status_counts()` untuk status `quot/unpaid` dan `pending` | `orders.view` |
| Stok rendah | `low_stock_items(5)`: jumlah barang dan 5 nama pertama | `inventory.view` |
| Pintasan | Tautan ke Kasir, Produk, Pelanggan | izin menu masing-masing |

- Fungsi-fungsi ini sudah ada dan sudah dijaga izin. `order_status_counts` berjalan dengan RLS pemanggil.
- Muat bersamaan. Saat memuat, angka diganti tanda "–" dengan `aria-busy`.
- Kalau gagal, tampilkan pesan satu baris dan tombol "Coba lagi". Blok lain tetap tampil.
- Admin tanpa izin apa pun melihat sapaan dan teks: "Belum ada menu untuk akun Anda. Hubungi Master Admin."

## Batasan teknis

- Jarak hanya 0, 8, 16, dan 24 px. Target sentuh minimal 48 px. `ui-check` harus 0 pelanggaran.
- Halaman depan di-prerender: pembuka harus tampil tanpa JavaScript, dan ilustrasi tidak boleh bergantung pada `window`.
- CSP sekarang: tanpa skrip inline. SVG inline di JSX aman.
- Teks berbahasa Indonesia yang singkat dan jelas. Tanggal memakai `Intl.DateTimeFormat('id-ID', { timeZone: 'Asia/Jakarta' })`.

## Cara membuktikan

1. **Playwright CLI (Edge):**
   - Tangkapan sebelum dan sesudah di 360, 390, 768, 1024, dan 1440 px untuk halaman depan dan Beranda.
   - Cek tidak ada yang meluber dan h1 benar.
2. **Izin:**
   - Masuk sebagai `kasir@local.test` (staff_admin). Blok dan menu tanpa izin tidak tampil.
   - Masuk sebagai Master: semua tampil.
3. **Pemeriksaan:**
   - `web-design-guidelines` pada berkas yang disentuh, temuan diperbaiki.
   - Dicek ulang dengan prinsip `design-taste-frontend`.
4. **Uji otomatis:**
   - `node scripts/ui-check.mjs` 0 pelanggaran.
   - `npm run build` lulus (typecheck dan prerender).
   - HTML prerender `/` memuat h1 baru.
5. **Regresi singkat:**
   - Tamu tambah ke keranjang lalu checkout minta login.
   - Kasir masih bisa menambah barang.
   - Keyboard: Tab menampilkan fokus pada menu dan tombol pembuka.

## Keputusan agen (bisa dikoreksi)

- Ilustrasi tag dibuat sendiri dalam SVG. Belum ada foto produk asli yang cocok untuk pembuka.
- Kelompok menu dan nama kelompok seperti tabel di atas.
- Batas stok rendah di Beranda memakai 5, sama dengan bawaan halaman Stok rendah.
- Referensi gaya dari awesome-design hanya dipakai untuk pola susunan: kartu ala Airbnb untuk toko, navigasi ala Linear untuk admin. Logo dan nama merek tidak dipakai.
- Skill image-to-code tidak bisa membuat gambar di sesi ini. Acuannya diganti tangkapan layar Playwright dan sketsa di dokumen ini.
