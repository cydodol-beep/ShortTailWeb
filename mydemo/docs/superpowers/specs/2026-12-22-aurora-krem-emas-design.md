# Rancangan tampilan: Aurora Krem Emas

Tanggal: 2026-12-22 · Status: disetujui pemilik 2026-12-22 (dengan tambahan halaman hasil pindai QR)

## Maksud

Pemilik ingin admin dan halaman pelanggan memakai satu gaya yang modern dan terasa mewah
(Aurora Gradient, palet D "Krem emas": hijau tua dan emas di atas krem), dengan jarak yang rapi
dan nyaman untuk jempol, serta tanda proses yang jelas dan bermerek setiap kali aplikasi masih bekerja.

## Sasaran

- Satu gaya Aurora Krem Emas untuk semua halaman admin dan halaman pelanggan.
- Lima aturan jarak berlaku di semua halaman yang termasuk cakupan:
  1. Satu skala: hanya 8, 16, 24 px untuk jarak, padding, dan margin.
  2. Kelompok: 8 px di dalam satu kelompok, 24 px antar kelompok.
  3. Satu garis tepi: judul, kartu, dan tabel di satu halaman mulai dari garis kiri yang sama
     (tepi halaman 16 px di HP, 24 px di layar lebar).
  4. Padding kartu sama di semua sisi (16 px di HP, 24 px di layar lebar).
  5. Tombol dan kolom isian setinggi 48 px, dengan jarak 8 px antar tombol.
- Branded loader untuk semua proses yang belum selesai: memuat data dan menyimpan atau mengirim.

## Bukan sasaran

- Dokumen cetak (struk, surat konsinyasi, cetak tag, halaman print): tetap putih-hitam.
- Tidak ada perubahan database, izin, atau alur bisnis.
- Tidak memakai logo, nama, atau huruf khas merek lain. Hanya nuansa warna hijau tua dan emas.

## Yang dianggap gagal

- Teks, harga, atau angka jadi sulit dibaca (kontras di bawah WCAG AA 4.5:1 untuk teks biasa).
- Halaman HP 360 px melebar ke samping, atau tombol lebih kecil dari 48 px.
- Kasir terasa lambat karena efek latar yang berat.
- Tombol simpan bisa diklik dua kali saat proses masih berjalan.

## Batasan

- Stack tetap: React 19, Tailwind v4, tanpa pustaka UI baru.
- Blueprint 1.3 mengatur tiga identitas (Sketchbook, Emerald, Warm Paper). Rancangan ini
  menggantikan ketiganya atas permintaan pemilik, termasuk Warm Paper di halaman hasil pindai QR. Catat di `SHORTTAIL_IMPLEMENTATION_STATUS.md`.
- Hormati `prefers-reduced-motion`.

## Pendekatan yang dipertimbangkan

1. **Token pusat dan komponen bersama, lalu sapu tiap halaman (dipilih).** Warna, jarak, dan
   bentuk ditetapkan sekali di `index.css` dan `components/ui.tsx` (tombol, isian, kartu, dialog,
   pesan galat, loader). Setelah itu setiap halaman dirapikan agar memakai komponen itu dan skala
   8/16/24. Hasilnya konsisten dan mudah diubah lagi, tetapi menyentuh hampir semua berkas halaman.
2. **Hanya mengganti isi kelas lama** (`.sketch-card` dan sebagainya dibuat bergaya Aurora). Cepat,
   tetapi aturan jarak dan tombol 48 px tetap tidak terpenuhi karena jarak ditulis langsung di
   halaman, dan nama kelas jadi menyesatkan.
3. **Pustaka UI baru (misalnya shadcn/ui).** Komponen siap pakai, tetapi menambah dependensi dan
   berarti menulis ulang hampir semua layar. Terlalu besar untuk perubahan tampilan.

Pemilik menyerahkan cara pengerjaan. Pendekatan 1 dipilih. Kelas lama `.sketch-*` dialihkan
sementara ke gaya baru agar tidak ada sudut yang terlewat selama penyapuan, lalu dihapus.

## Rancangan

### Warna (token di `@theme`)

| Token | Nilai | Pakai untuk |
|---|---|---|
| `cream` | `#FBF8F1` | Latar dasar halaman |
| `card` | `#FFFFFF` (90%) | Kartu, dialog |
| `line` | `#E8DDBF` | Garis kartu dan isian |
| `green` | `#006039` | Tombol utama, tautan, fokus |
| `green-deep` | `#00452A` | Hover tombol utama, judul kuat |
| `green-soft` | `#CFE3D6` | Cahaya Aurora, label status aktif |
| `gold` | `#C9A14A` | Aksen, garis loader |
| `gold-text` | `#7A5B16` | Teks emas di atas latar terang (lolos AA) |
| `gold-soft` | `#F1E4C2` | Cahaya Aurora, sorotan |
| `on-green` | `#F6E7B8` | Teks di atas tombol hijau |
| `text` | `#14231B` | Teks utama |
| `text-muted` | `#4F5B53` | Teks pendukung |

Status (berhasil, peringatan, bahaya) memakai hijau, kuning tua, dan merah yang lolos AA.

### Latar Aurora

Kelas `.aurora` pada pembungkus halaman admin dan pelanggan: empat cahaya radial lembut (hijau muda
dan emas muda) di atas krem, diam, `background-attachment: fixed` di layar lebar. Tidak ada animasi
dan tidak ada `backdrop-filter` di kasir, supaya ringan.

### Komponen bersama (`components/ui.tsx`)

- **Tombol:** `btnPrimary` (gradasi hijau, teks `on-green`), `btn` (putih, garis `line`, teks hijau),
  `btnDanger` (putih, teks merah). Semua `min-h-12`, sudut bulat penuh, jarak antar tombol `gap-2`.
  Satu tombol utama per layar atau per kartu yang menunggu tindakan.
- **Isian:** `input`, setinggi 48 px, garis `line`, fokus cincin hijau.
- **Kartu:** `card` (putih, garis `line`, sudut 16 px, bayangan halus, `p-4 md:p-6`).
- **Dialog dan pesan galat:** mengikuti kartu.
- **Huruf:** Plus Jakarta Sans untuk judul dan isi. Fredoka (gaya komik) tidak dipakai lagi.
  JetBrains Mono tetap untuk angka, SKU, dan ID. Caveat tetap untuk teks melengkung Lost & Found.

### Branded loader

- **`BrandLoader`** untuk memuat data. Logo toko (dari pengaturan toko, disimpan di cache
  lokal setelah dimuat pertama kali) atau monogram "ST" di dalam cincin bergradasi hijau-emas yang
  berputar (48 px), dengan keterangan di bawahnya, misalnya "Memuat pesanan…". `role="status"`.
  Jika pengguna memilih kurangi animasi, cincin berdenyut pelan dan tidak berputar.
- **`Spinner`** versi kecil (16 px) di dalam tombol. Selama proses, tombol menampilkan spinner,
  label berubah ("Menyimpan…"), dan tombol terkunci sampai selesai.
- Semua tulisan "Memuat…" (sekitar 30 tempat) diganti `BrandLoader`. Semua tombol simpan, kirim,
  bayar, dan hapus yang menunggu server memakai `Spinner`.

### Cakupan halaman

- **Pelanggan:** beranda toko, laci keranjang, checkout, akun, `/anabul`, `/pet`, daftar reseller,
  halaman 404.
- **Halaman hasil pindai QR** (`/t/…`, `/p/…`), ditambahkan pemilik: Lost & Found dan Anabul Passport
  memakai Aurora Krem Emas. Tetap tanpa navigasi toko, tombol WhatsApp tetap paling menonjol, dan
  teks melengkung Caveat di atas foto tetap ada.
- **Admin:** login, undangan, kerangka admin (atas, samping, navigasi bawah HP), beranda, kasir,
  pesanan, produk, konsinyasi, kategori, stok, pengaturan toko, pengiriman, pelanggan, anabul,
  admin dan role, audit log, persetujuan diskon.

### Urutan dan pengiriman

1. Token, latar, komponen bersama, dan loader.
2. Halaman pelanggan, lalu pull request pertama agar pemilik bisa menilai lebih awal.
3. Halaman admin, lalu pull request kedua.

### Pengujian

- `tsc` dan `npm run build` (termasuk varian `/mydemo`) harus bersih.
- Di browser dengan backend uji, di 360 px dan 1280 px: setiap halaman dalam cakupan tidak melebar,
  semua tombol setinggi 48 px atau lebih, jarak hanya kelipatan 8, dan loader muncul saat memuat
  dan menyimpan.
- Periksa kontras pasangan warna utama.
- Uji database tidak perlu dijalankan ulang karena tidak ada perubahan database.

## Diserahkan ke pembangun

- Bentuk persis cahaya Aurora dan bayangan kartu, selama tetap ringan dan lolos kontras.
- Cara membagi tabel admin yang padat di layar HP (geser ke samping atau jadi kartu), selama
  aturan 48 px dan 8 px terpenuhi.
- Pengecualian kecil untuk teks (tinggi baris, jarak huruf) tidak dihitung sebagai jarak.
