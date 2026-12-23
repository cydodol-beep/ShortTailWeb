# Dokumentasi Lengkap AI Prompting — Aplikasi Web ShortTail Web Store

Dokumen ini berisi panduan perintah (*prompting*) terstruktur untuk membangun ulang, memodifikasi, atau mengembangkan seluruh aplikasi **ShortTail Web Store** beserta seluruh fitur, skema database Supabase, desain UI/UX, dan modul latar belakangnya secara lengkap dan konsisten menggunakan AI Coding Assistant.

Setiap bagian dilengkapi dengan:
1. **Konteks & Tujuan Modul** (penjelasan teknis dan fungsional).
2. **Blok Prompt Siap Pakai** (dapat langsung disalin dan ditempelkan ke AI).
3. **Spesifikasi Teknis & Aturan Wajib** (detail nama tabel, kolom, parameter URL, serta batasan arsitektur agar hasil AI presisi dan tidak merusak fitur lain).

---

## Daftar Isi

1. [Gambaran Umum Aplikasi & Tech Stack](#bagian-1-gambaran-umum-aplikasi--tech-stack)
2. [Identitas Visual, Tipografi & Desain UI/UX](#bagian-2-identitas-visual-tipografi--desain-uiux)
3. [Skema Database Supabase, Storage & Optimasi Koneksi](#bagian-3-skema-database-supabase-storage--optimasi-koneksi)
4. [Gerbang Autentikasi & Registrasi Pelanggan (`CustomerValidation`)](#bagian-4-gerbang-autentikasi--registrasi-pelanggan-customervalidation)
5. [Halaman Toko Online, Katalog, Keranjang, Checkout & Fitur B2B/CS](#bagian-5-halaman-toko-online-katalog-keranjang-checkout--fitur-b2bcs)
6. [Modul Lost & Found Smart Pet Tag (Manajemen & Scan QR Publik)](#bagian-6-modul-lost--found-smart-pet-tag-manajemen--scan-qr-publik)
7. [Modul Anabul Passport (Manajemen & Scan QR Publik)](#bagian-7-modul-anabul-passport-manajemen--scan-qr-publik)
8. [Modul Thank You Note Landing Page](#bagian-8-modul-thank-you-note-landing-page)
9. [Modul Silent Web Traffic & Visitor Analytics](#bagian-9-modul-silent-traffic--visitor-analytics)
10. [Urutan Eksekusi Prompt & Checklist Anti-Bug](#bagian-10-urutan-eksekusi-prompt--checklist-anti-bug)

---

## Bagian 1: Gambaran Umum Aplikasi & Tech Stack

### Konteks Modul
**ShortTail Web Store** adalah aplikasi *Single Page Application (SPA)* pemesanan mandiri (*self-service ordering*) untuk produk camilan alami & kebutuhan hewan peliharaan (*pet goods*) merek **ShortTail.id**, yang terintegrasi dengan database POS Supabase dan dilengkapi ekosistem fitur khusus pemilik anabul (**Lost & Found Smart Pet Tag**, **Anabul Passport**, **Thank You Note**, **Pendaftaran Reseller**, serta **Silent Traffic Analytics**).

### Prompt Siap Pakai — Fondasi Proyek & Routing

```text
Buatkan aplikasi web SPA modern untuk "ShortTail Web Store" (brand ShortTail.id — Healthy Treats & Pet Goods untuk Anabul) menggunakan stack berikut:
- Framework: React 19 + TypeScript + Vite
- Styling: Tailwind CSS v4 (@import "tailwindcss"; di src/index.css)
- Animasi & Ikon: motion/react (Framer Motion) dan lucide-react
- Backend / Database: Supabase JS Client (@supabase/supabase-js) menggunakan ENV VITE_SUPABASE_URL dan VITE_SUPABASE_ANON_KEY

Implementasikan sistem routing berbasis URL query parameter & pathname (state viewMode di App.tsx dengan dukungan popstate dan hashchange) tanpa library router eksternal, dengan 6 mode halaman berikut:
1. "store" (Default): Halaman gerbang pelanggan -> Katalog & Belanja Toko Online.
2. "lost-found" (?page=lost-found atau path mengandung "lost"/"found"): Halaman manajemen Lost & Found Smart Pet Tag untuk pemilik.
3. "public-tag" (?page=tag&cust=...&pet=... atau ?cust=... tanpa passport/lost-found): Halaman publik view-only hasil scan QR tag Lost & Found.
4. "anabul-passport" (?page=anabul-passport atau path mengandung "passport"): Halaman manajemen Anabul Passport untuk pemilik.
5. "public-passport-tag" (?page=passport-tag&cust=...&pet=...): Halaman publik view-only hasil scan QR Anabul Passport.
6. "thankyou-note" (?page=thankyou-note atau path mengandung "thank"): Landing page Thank You Note resmi ShortTail.id.

Aturan Penting:
- Jangan gunakan window.alert atau confirm native untuk aksi kritikal bila bisa ditangani UI state/banner inline (kecuali fallback darurat), dan pastikan semua link/aksi aman di desktop maupun browser mobile (iOS Safari & Android Chrome).
- Sinkronkan <title>, meta description, dan inline SVG favicon huruf "S" berlatar emerald pada index.html agar tidak terjadi request /favicon.ico 404.
```

---

## Bagian 2: Identitas Visual, Tipografi & Desain UI/UX

### Konteks Modul
Aplikasi memiliki dua nuansa visual utama yang saling melengkapi:
1. **Storefront & Customer Portal**: Modern, bersih, berkepercayaan tinggi dengan palet `slate-50` / `white`, aksen utama `emerald-600`–`emerald-800` dan `teal-600`–`teal-800`, serta aksen sekunder `purple-600` (untuk badge varian produk) dan `amber-500`–`amber-600` (untuk program Reseller).
2. **Kartu Identitas Anabul (Lost & Found & Anabul Passport)**: Estetika **Warm Paper / Terracotta / Sage** (`#FAF8F5` background kertas hangat, border `#EAE4DC`, tipografi judul ramah `Plus Jakarta Sans`, aksen tulisan tangan `Caveat` untuk teks lengkung/catatan pribadi, tombol CTA merah bata/terracotta `#D95D39` atau dark slate/emerald sesuai fungsi).

### Prompt Siap Pakai — Sistem Desain & Tipografi

```text
Terapkan sistem desain UI/UX berikut di seluruh aplikasi:

1. Tipografi & Google Fonts (di index.html):
   - Muat font 'Plus Jakarta Sans' (400..800), 'Inter' (400..700), dan 'Caveat' (600, 700).
   - Gunakan 'Plus Jakarta Sans' sebagai font utama antarmuka dan judul kartu tag anabul.
   - Gunakan 'Caveat' khusus untuk aksen teks lengkung SVG atau catatan hangat pada kartu Lost & Found.
   - Tambahkan atribut `translate="no"` dan class `notranslate` pada elemen nama anabul (<h1>) di halaman Lost & Found dan Anabul Passport agar Google Translate browser tidak menerjemahkan nama hewan peliharaan (misal "Kopi" menjadi "Coffee").

2. Palet Warna Toko (Storefront):
   - Background utama: bg-slate-50, kartu produk: bg-white rounded-3xl border border-slate-200/90 dengan aksen border bawah border-b-4 border-b-emerald-500.
   - Warna utama aksi & brand: emerald-600, hover emerald-700, gradien header/banner emerald-600 via teal-600 to emerald-800.
   - Badge varian produk: purple-600 / purple-50.
   - Banner & CTA kemitraan reseller: amber-500 / amber-600.

3. Palet Warna Kartu Tag Anabul (Lost & Found & Anabul Passport):
   - Latar halaman tag: #FAF8F5 dengan tekstur kartu putih bersih, border halus #EAE4DC, radius besar (rounded-[28px] / rounded-3xl).
   - Aksen hangat: Terracotta (#D95D39), Sage Green (#EBF4EE / #2F6F4E), Soft Sand (#F5EFE6).
   - Tampilan mobile-first terpusat (max-w-md / max-w-lg mx-auto) agar optimal saat dibuka dari hasil scan QR code di smartphone.
```

---

## Bagian 3: Skema Database Supabase, Storage & Optimasi Koneksi

### Konteks Modul
Seluruh aplikasi terhubung ke Supabase dengan prinsip:
- **Resilient Fetch & Preconnect**: Koneksi tahan gangguan sementara (retry otomatis pada *transient network error*), preconnect DNS Supabase di `index.html`, dan *in-memory cache* 2 menit (`src/lib/storeCache.ts`).
- **Lazy Image Hydration**: Saat memuat katalog produk, ambil metadata ringan terlebih dahulu (tanpa `main_image_url` yang bisa berisi Base64 MB-an), lalu hidrasi gambar secara bertahap per batch (10 produk × 3 gelombang konkuren).
- **Quota-Safe Storage & Kompresi Foto**: Helper `src/lib/storage.ts` menjaga `localStorage` agar tidak pernah memunculkan error `QuotaExceededError` dengan membuang Base64 besar dari cache lokal tanpa mengubah data React state atau Supabase, serta `compressImageFileToDataUrl()` untuk mengompresi foto anabul ke WebP/JPEG maksimal 640px.

### Prompt Siap Pakai — Konfigurasi Supabase, Cache & Storage Aman

```text
Implementasikan layer koneksi database Supabase dan manajemen storage lokal dengan spesifikasi berikut:

1. Klien Supabase (src/lib/supabase.ts):
   - Inisialisasi createClient(VITE_SUPABASE_URL, VITE_SUPABASE_ANON_KEY) dengan custom fetch wrapper yang otomatis melakukan retry pada error jaringan sementara/timeout agar tahan terhadap koneksi seluler yang tidak stabil.
   - Tambahkan <link rel="preconnect"> dan <link rel="dns-prefetch"> ke domain Supabase di index.html.

2. Tabel & Kolom Supabase yang Digunakan:
   - `store_settings`: `store_name`, `store_logo`.
   - `categories`: `id`, `name`, `sort_order`.
   - `products`: `id`, `name`, `description`, `sku`, `category`, `category_id`, `base_price`, `stock_quantity`, `has_variants`, `unit_weight_grams`, `is_active`, `status`, `main_image_url`, `created_at`.
   - `product_variants`: `id`, `product_id`, `variant_name`, `sku`, `price_adjustment`, `stock_quantity`, `weight_grams`, `variant_image_url`.
   - `customers`: `id`, `name`, `phone` (format normalisasi '628...'), `address`, `province`, `city`, `postcode`, `pets` (JSONB array profil anabul), `pet_links` (JSONB map link permanen QR Lost & Found & Anabul Passport), `pet_gps_sharing` (JSONB preferensi GPS per anabul), `created_at`.
   - `orders`: `id`, `custom_order_id` (format WEB-YYYYMMDD-XXXX), `source` ('pos'), `status` ('pending'), `subtotal`, `shipping_fee`, `total_amount`, `recipient_name`, `recipient_phone`, `recipient_address`, `recipient_province`, `recipient_city`, `notes`, `created_at`.
   - `order_items`: `id`, `order_id`, `product_id`, `variant_id`, `variant_name_snapshot`, `quantity`, `price_at_purchase`.
   - `reseller_registrations`: `name`, `phone`, `email`, `address`, `city`, `province`, `reseller_type` ('shorttail_brand' | 'white_label'), `business_name`, `notes`, `created_at`.
   - `web_traffic_sessions` + RPC & Views (lihat Bagian 9).

3. Skrip Migrasi SQL yang Wajib Ada di `supabase/migrations/`:
   - `20261109_add_pet_links_to_customers.sql`: Menambah kolom `pets` (JSONB default `'[]'`) dan `pet_links` (JSONB default `'{}'`) pada `public.customers` beserta GIN index.
   - `20261110_add_pet_gps_sharing_to_customers.sql`: Menambah kolom `pet_gps_sharing` (JSONB default `'{}'`) pada `public.customers`.
   - `20261208_create_web_traffic_analytics.sql`: Membuat tabel `web_traffic_sessions`, fungsi RPC `track_traffic_session` & `track_traffic_heartbeat`, serta 6 analytical views.

4. Caching & Anti-QuotaExceededError (`src/lib/storeCache.ts` & `src/lib/storage.ts`):
   - `storeCache.ts`: Cache in-memory 2 menit untuk katalog & `store_settings`.
   - Optimasi loading katalog: query awal `products` HANYA mengambil kolom metadata (tanpa `main_image_url`), baru jalankan `hydrateProductImages()` secara asynchronous per 10 item dalam 3 gelombang konkuren setelah user masuk ke tampilan `store`.
   - `storage.ts`: Fungsi `safeSaveActiveCustomer`, `safeSavePetsCache`, dan `safeSaveCart` yang otomatis menghapus cache lama atau memangkas string Base64 > 48KB khusus di salinan `localStorage` jika kuota penuh, tanpa pernah merusak state React atau payload ke Supabase.
   - Sediakan `compressImageFileToDataUrl(file, maxDimension=640, quality=0.82)` menggunakan HTML Canvas (prioritas `image/webp`, fallback `image/jpeg`) untuk upload foto anabul.
```

---

## Bagian 4: Gerbang Autentikasi & Registrasi Pelanggan (`CustomerValidation`)

### Konteks Modul
Sebelum berbelanja di katalog, pelanggan memasukkan nomor HP / WhatsApp mereka. Sistem menormalkan nomor HP (`08...` atau `8...` menjadi `628...`), memeriksa kecocokan di tabel `customers` Supabase, menampilkan konfirmasi dengan **data pribadi disamarkan (PII Masking)** untuk privasi, atau menyediakan formulir registrasi pelanggan baru jika nomor belum terdaftar.

### Prompt Siap Pakai — Modul Validasi & Privasi Pelanggan

```text
Buatkan komponen gerbang pelanggan `CustomerValidation.tsx` beserta utility masking di `src/lib/utils.ts`:

1. Normalisasi & Masking Privasi (`src/lib/utils.ts`):
   - `normalizePhoneNumber(input)`: Ubah `0812...` / `812...` / `+62812...` menjadi format standar `62812...`.
   - `maskName(name)`: Samarkan huruf tengah tiap kata (misal "Budi Santoso" -> "B*d* S*n*o*o").
   - `maskPhoneNumber(phone)`: Tampilkan kode negara/prefix dan 4 digit akhir saja, tengah diganti `*` (misal `+62 812-****-7890`).
   - `maskAddress(address)`: Pertahankan huruf awal tiap kata alamat jalan (misal "Jl. Sudirman No. 12" -> "J*. S******* N*. 1*"), sementara kota, provinsi, dan kode pos tetap terbaca.

2. Alur `CustomerValidation`:
   - Tampilkan kartu selamat datang elegan berlogo toko dengan input Nomor WhatsApp / HP.
   - Saat user mengetik nomor HP dan menekan "Cek / Masuk", cari di tabel `customers` Supabase berdasarkan variasi format nomor (`628...` atau `08...`).
   - Jika ditemukan: Tampilkan preview profil dengan nama, nomor HP, dan alamat yang sudah di-masking untuk konfirmasi bahwa akun benar miliknya, lalu tombol "Lanjut Belanja sebagai Pelanggan Ini".
   - Jika belum terdaftar: Buka formulir pendaftaran pelanggan baru berisi Nama Lengkap, Nomor WhatsApp (otomatis terisi), Alamat Lengkap, Provinsi, Kota/Kabupaten, dan Kode Pos (opsional), lalu simpan ke tabel `customers` dan langsung login ke toko.
   - Sediakan pintasan menuju halaman "Thank You Note" dan "Lost & Found" dari halaman gerbang bila relevan.
```

---

## Bagian 5: Halaman Toko Online, Katalog, Keranjang, Checkout & Fitur B2B/CS

### Konteks Modul
Setelah tervalidasi, pelanggan masuk ke halaman utama **ShortTail Web Store** dengan komponen lengkap: `Navbar` (beserta pop-up modal fitur **Self-Service Shop**), filter kategori & pencarian real-time, `ProductCard`, `ProductDetailModal`, `CartDrawer`, `CheckoutModal`, `WhatsAppChatModal`, dan `ResellerModal`.

### Prompt Siap Pakai — Navbar & Pop-Up Pilihan Self-Service Shop

```text
Buatkan komponen `Navbar.tsx` yang sticky di bagian atas halaman toko dengan ketentuan:
1. Baris Utama:
   - Logo toko & nama toko (`ShortTail Web Store`), jika diklik dapat me-reset filter/kembali ke atas.
   - Tombol **"Self-Service Shop"**: Ketika diklik, JANGAN pakai dropdown yang terpotong, melainkan buka **Floating Pop-Up Modal terpusat di tengah layar** (dirender di luar elemen `<header>` yang memiliki `backdrop-blur-md` agar `position: fixed` selalu mengacu pada viewport penuh, disertai animasi fade/scale dan backdrop gelap blur).
   - Isi Pop-Up Modal "Self-Service Shop": Dua pilihan kartu/tombol interaktif:
     a) **Lost & Found** (QR Pet Tag Darurat & Pelacakan Lokasi Anabul Hilang) -> memanggil `onOpenLostAndFound`.
     b) **Anabul Passport** (Kartu Identitas Digital & Bio Lengkap Anabul) -> memanggil `onOpenAnabulPassport`.
   - Badge pelanggan aktif menampilkan nama dan nomor HP yang sudah di-masking (`maskPhoneNumber`) + tombol "Ganti" untuk berganti akun pelanggan.
   - Tombol "Jadi Reseller" (membuka `ResellerModal`), tombol "Tanya WA" (membuka `WhatsAppChatModal`), dan tombol "Keranjang" dengan badge jumlah item.
2. Baris Pencarian & Kategori:
   - Input pencarian real-time (mencocokkan nama produk, deskripsi, atau kategori).
   - Deretan tab kategori horizontal scrollable ("Semua Produk" + daftar kategori dari tabel `categories` Supabase).
```

### Prompt Siap Pakai — Katalog, Detail Varian, Keranjang & Checkout

```text
Buatkan komponen katalog, detail produk, keranjang belanja, dan konfirmasi checkout:

1. `ProductCard.tsx` (dibungkus `React.memo`):
   - Tampilkan gambar aspek 1:1 (`loading="lazy"`, fallback ikon paket jika gambar belum terhidrasi), badge SKU, badge jumlah varian (warna ungu jika `has_variants`), badge status stok ("Stok Habis" atau rentang stok), dan tag kategori.
   - Harga otomatis menampilkan rentang min–max jika produk memiliki varian (`getProductPriceDisplay`).
   - Tombol aksi: Jika punya varian -> tombol "Pilih Varian" yang membuka modal detail; jika tanpa varian -> tombol "+ Keranjang" atau stepper +/- langsung di kartu.

2. `ProductDetailModal.tsx`:
   - Mendukung deep-link URL `?product=<id>` atau `?product_id=<id>`.
   - Pemilih varian interaktif (radio card grid) yang otomatis memperbarui harga, SKU, berat (gram), stok, dan gambar varian (`variant_image_url`). Varian stok 0 dinonaktifkan.
   - Tombol "Salin Link" (menyalin `?product=<id>`), tombol "Tanya Admin WA" (membuka `WhatsAppChatModal` terisi otomatis dengan produk ini), dan tombol/stepper Tambah ke Keranjang.

3. `CartDrawer.tsx`:
   - Drawer geser dari kanan menampilkan daftar item keranjang (gambar, nama, badge varian, harga satuan, kontrol +/- qty terbatasi stok maksimum, hapus item).
   - Menampilkan ringkasan data penerima dengan nama, no HP, dan alamat yang di-masking + textarea "Catatan Pesanan (Opsional)".
   - Footer menampilkan subtotal, label sumber "WebStore", total pembayaran, dan tombol "Proses Checkout Sekarang".

4. `CheckoutModal.tsx` & Logika `handleCheckout` di `App.tsx`:
   - Generate `custom_order_id` format `WEB-YYYYMMDD-XXXX`.
   - Insert 1 baris ke tabel `orders` (`source: 'pos'`, `status: 'pending'`, subtotal, data penerima) lalu insert semua item ke `order_items` (`order_id`, `product_id`, `variant_id`, `variant_name_snapshot`, `quantity`, `price_at_purchase`).
   - Setelah sukses, kosongkan keranjang dan tampilkan `CheckoutModal` (nomor pesanan, daftar ringkasan barang, total, tombol konfirmasi kirim pesan detail pesanan ke WhatsApp admin `6287888177362`, dan tombol pintasan ke "Thank You Note").
```

### Prompt Siap Pakai — Chat Admin WhatsApp & Pendaftaran Reseller + Footer Toko

```text
Buatkan dua modal layanan pelanggan & kemitraan serta struktur footer toko utama:

1. `WhatsAppChatModal.tsx` (Admin WA: `6287888177362`):
   - Pengguna dapat menempelkan link produk (`?product=xxx`), mencari/memilih produk langsung dari dropdown katalog, memilih pertanyaan cepat (preset chips seperti "Apakah produk ini ready stok?", "Bisa minta real picture?", dll.), atau menulis pertanyaan kustom.
   - Tampilkan kotak pratinjau pesan WhatsApp secara live sebelum dikirim, lalu tombol "Kirim ke WhatsApp" menuju `https://wa.me/6287888177362?text=...`.

2. `ResellerModal.tsx` (Email Admin: `shorttail.id@gmail.com`, WA: `6287888177362`):
   - Pilihan 2 tipe kemitraan:
     a) `shorttail_brand`: Menjual produk resmi berlabel kemasan ShortTail.id.
     b) `white_label`: Produk tanpa merek/atribut satuan untuk dijual dengan brand mitra sendiri.
   - Form data pendaftar (prefill otomatis dari pelanggan aktif jika sudah login): Nama Lengkap*, No. WhatsApp*, Alamat Email*, Nama Toko/Usaha, Kota, Alamat, Catatan.
   - Saat disubmit:
     1) Simpan ke tabel `reseller_registrations` di Supabase.
     2) Kirim notifikasi email di latar belakang via `https://formsubmit.co/ajax/shorttail.id@gmail.com`.
     3) Buka WhatsApp admin dengan template pesan dimulai teks *"saya tertarik menjadi reseller shorttail.id"* beserta rincian form.

3. Floating Action & Footer Toko Utama (`App.tsx`):
   - Floating Cart Bar di bawah (sticky) muncul saat `cartTotalItems > 0`.
   - Floating Action Button "Tanya Admin WA" di kanan bawah.
   - Footer halaman toko berisi copyright serta HANYA 2 tombol tautan: **Thank You Note** dan **Pendaftaran Kemitraan Reseller** (JANGAN menaruh link Anabul Passport di footer).
```

---

## Bagian 6: Modul Lost & Found Smart Pet Tag (Manajemen & Scan QR Publik)

### Konteks Modul
Fitur **Lost & Found** berfungsi sebagai kartu darurat digital untuk hewan peliharaan yang hilang. Terdiri dari dua tampilan:
1. `LostAndFoundPage` (`?page=lost-found`): Halaman pemilik untuk mengelola profil banyak anabul (*multi-pet switcher*), mengunggah foto (terkompresi via `compressImageFileToDataUrl`), menyalin link tag permanen (`?page=tag&cust=...&pet=...`), mencetak/mengunduh QR Code, dan mengatur detail tag.
2. `PublicPetTagPage` (`?page=tag&cust=...&pet=...`): Halaman publik *view-only* (tanpa kontrol edit/navigasi toko) saat seseorang memindai QR Code di kalung anabul.

### Prompt Siap Pakai — Lost & Found Smart Pet Tag

```text
Buatkan modul Lost & Found di `src/pages/LostAndFound/` yang mencakup `LostAndFoundPage.tsx` (manajemen pemilik) dan `PublicPetTagPage.tsx` (halaman publik scan QR):

1. Struktur Data Profil Anabul & Isolasi State:
   - Simpan array `pets` di kolom JSONB `customers.pets` dan map tautan permanen di `customers.pet_links`.
   - Kunci link permanen Lost & Found menggunakan format key tag standar (`petId` atau key default) dan URL `?page=tag&cust=<custId_atau_phone>&pet=<petId>`.
   - Saat menyimpan perubahan dari Lost & Found, WAJIB pertahankan field milik Anabul Passport (`passport_link`, `passport_enable_gps_sharing`) agar tidak terhapus/tertimpa!

2. Elemen Visual & Konten Halaman Lost & Found (Keduanya: Manajemen & Publik):
   - Header kartu bertema Warm Paper (#FAF8F5): Badge "Smart Pet Tag", foto avatar bulat anabul, serta **teks lengkung SVG** di bawah foto (font `Caveat`, misal pesan singkat pemilik seperti *"Scan jika aku tersesat"* yang dapat diedit di modal edit).
   - **Pill Temperamen** (misal *"I am nervous"* / *"Friendly"* / *"Shy"*) yang dapat disesuaikan.
   - Nama anabul (`<h1>` dengan `translate="no" className="notranslate"`), ras/jenis, dan nomor microchip (jika diisi).
   - **Tombol Darurat** interaktif untuk menghubungi pemilik secepatnya.
   - **Kartu WhatsApp Utama** dengan toggle **"One-Time GPS Location Sharing"** (`enable_gps_sharing`, **default OFF / `false`** untuk Lost & Found).
     - Saat tombol WA diklik dan GPS aktif, panggil `detectOneTimeGps()` secara sinkron di dalam event handler klik (TANPA `await` sebelumnya agar izin lokasi iOS Safari tidak terblokir), lalu sisipkan link Google Maps koordinat ke pesan WhatsApp sebelum membuka URL lewat `dispatchWhatsAppUrl()` (`src/lib/gpsWhatsApp.ts`).
   - **Komponen `<PetBioSection />`** (`src/components/PetBioSection.tsx`):
     - Dikontrol oleh toggle per-anabul **`show_pet_details` (default OFF / `false`)**.
     - Jika aktif, tampilkan informasi detail anabul (Tanggal Lahir / Umur, Jenis Kelamin, Ras, Warna/Ciri Khusus, Status Steril, Riwayat Vaksin, Alergi/Catatan Medis, Makanan Favorit, Sifat/Kebiasaan, Kontak Dokter Hewan) menggunakan struktur JSONB yang rapi.

3. Fitur Manajemen Pemilik (`LostAndFoundPage.tsx`):
   - Multi-pet switcher (+ Tambah Anabul, pilih tab anabul aktif).
   - Modal Edit Profil & Foto (input foto terkompresi max 640px, nama, ras, jenis kelamin, tanggal lahir, catatan lengkung SVG, temperamen, microchip, pesan WA kustom, label tombol, serta field bio lengkap `PetBioSection`).
   - Modal/Section QR Code Generator & Salin Link Permanen (`?page=tag&cust=...&pet=...`), serta tombol Preview Halaman Publik.
```

---

## Bagian 7: Modul Anabul Passport (Manajemen & Scan QR Publik)

### Konteks Modul
**Anabul Passport** adalah paspor/kartu identitas digital resmi anabul untuk kebutuhan sehari-hari (grooming, penitipan/pet hotel, klinik hewan, atau kenalan baru), terpisah secara fungsional dari mode darurat Lost & Found meskipun menggunakan profil dasar anabul dari database yang sama.

### Prompt Siap Pakai — Anabul Passport (Spesifikasi Terkini)

```text
Buatkan modul Anabul Passport di `src/pages/AnabulPassport/` (`AnabulPassportPage.tsx` untuk pemilik dan `PublicAnabulPassportPage.tsx` untuk halaman publik scan QR `?page=passport-tag&cust=...&pet=...`) dengan aturan ketat berikut:

1. Pemisahan State & Link Permanen dari Lost & Found:
   - Gunakan field khusus **`passport_link`** (`?page=passport-tag&cust=...&pet=...`) yang disimpan pada `pets[].passport_link` dan `customers.pet_links['passport_<petId>']`. JANGAN pernah menimpa `permanent_link` milik Lost & Found!
   - Gunakan field khusus **`passport_enable_gps_sharing`** yang disimpan terpisah pada objek pet dan `customers.pet_gps_sharing['passport_<petId>']`.
   - **Default One-Time GPS Location Sharing pada Anabul Passport WAJIB ON (`true`)** secara bawaan (apabila belum pernah diatur user, nilai defaultnya `true`).

2. Tata Letak & Elemen yang Harus Ditampilkan / Dihapus:
   - Header kartu paspor yang bersih tanpa badge "Smart Pet Tag", tanpa "Tombol Darurat", tanpa pill temperamen ("I am nervous"), dan tanpa teks lengkung SVG di bawah foto profil.
   - **Urutan Kartu Wajib**:
     1) Header Identitas Anabul (Foto bulat, Nama `<h1>` dengan `translate="no" className="notranslate"`, Ras/Jenis).
     2) **Kartu `<PetBioSection />` (Detail Biodata & Medis Anabul) WAJIB SELALU TAMPIL secara default** tanpa tombol/toggle ON-OFF, dan ditempatkan **DI ATAS** kartu WhatsApp ("Contact my Owner").
     3) **Kartu WhatsApp ("Contact my Owner")**:
        - Label tombol CTA default: **`Contact my Owner`**
        - Isi pesan WhatsApp otomatis default:
          `Halo Pawrent, saya ingin menanyakan sesuatu tentang *[nama_anabul]* (Tag #[tag_number])!\n\nMohon segera balas pesan ini atau telepon saya. Terima kasih banyak!`
        - Teks keterangan `<p>` di bawah/dalam kartu WhatsApp harus berbunyi tepat:
          **`Pesan Anda akan langsung terbuka di Whatsapp nomor Pemilik [no handphone]`** (dengan `[no handphone]` diisi nomor WhatsApp pemilik atau fallback informatif).
        - Toggle **One-Time GPS Location Sharing** berada pada kartu ini dengan default aktif (`true`).
   - Pada Modal Edit Anabul Passport: Hapus field input teks lengkung SVG, temperamen, microchip, label badge, dan label tombol yang tidak dipakai di Paspor agar form bersih dan fokus pada identitas, bio paspor, dan pengaturan pesan WhatsApp.
```

---

## Bagian 8: Modul Thank You Note Landing Page

### Konteks Modul
Halaman apresiasi resmi **ShortTail.id** (`?page=thankyou-note`, dapat diakses dari footer toko, modal sukses checkout, atau URL langsung) yang dirancang untuk kartu QR di dalam paket pengiriman guna membangun loyalitas pelanggan dan mendorong *repeat order*.

### Prompt Siap Pakai — Landing Page Thank You Note

```text
Buatkan halaman `src/pages/ThankYouNote/ThankYouNotePage.tsx` dengan struktur 5 bagian berikut:

1. Header Section:
   - Logo lockup ShortTail.id (tautan ke `https://shorttail.id`) + tagline `"Healthy Treats for Every Anabul"`.
   - Headline besar persuasif: *"Terima Kasih Telah Mempercayakan Camilan dan Pet Goods Terbaik untuk Anabul Tercinta."*
   - Banner foto hero aspect 16:9 dengan overlay gradien lembut dan badge `"100% Real Love"`.

2. Body Section (Surat Apresiasi Resmi):
   - Kartu putih bersih berisi pesan terima kasih tulus atas kepercayaan pelanggan terhadap ShortTail.id.
   - Penjelasan singkat komitmen kualitas: 100% daging asli & bahan alami tanpa pengawet sintetik/pewarna kimia.
   - Grid 3 keunggulan produk: **100% Bahan Alami**, **Teknologi Dehydrated**, dan **Higienis & Fresh Batch**.

3. Hook / Value Proposition (Promo Reorder):
   - Kartu gelap gradien (`from-slate-900 via-emerald-950 to-slate-900`) dengan badge **"Khusus Pelanggan Reorder"**, judul *"Ready for Another Special Promo?"*, dan penawaran khusus (potongan harga, gratis ongkir JaBoDeTaBek, hingga free sample — S&K Berlaku).

4. Call To Action (CTA):
   - Tombol utama mencolok **"Kunjungi Website Resmi ShortTail.id"** (`https://shorttail.id`) dan tombol **"Salin URL"** dengan umpan balik state `"Link Tersalin!"`.

5. Footer Customer Care:
   - Box bantuan dengan tombol **"Chat WhatsApp Admin"** (`https://wa.me/6287888177362?...`), link email `shorttail.id@gmail.com`, dan informasi jam layanan (`Senin – Minggu, 08:00 – 21:00 WIB`).
```

---

## Bagian 9: Modul Silent Web Traffic & Visitor Analytics

### Konteks Modul
Modul analitik pengunjung (`src/lib/trafficTracker.ts` + migrasi SQL `supabase/migrations/20261208_create_web_traffic_analytics.sql`) yang bekerja **100% diam-diam di latar belakang (zero UI footprint)** tanpa memunculkan widget, status bar, atau log apa pun di halaman web.

### Prompt Siap Pakai — Silent Traffic Tracker & Migrasi SQL Supabase

```text
Buatkan modul pelacakan trafik pengunjung yang bekerja diam-diam di latar belakang tanpa UI apa pun (`src/lib/trafficTracker.ts`) beserta file migrasi SQL Supabase (`supabase/migrations/20261208_create_web_traffic_analytics.sql`):

1. Persyaratan Pelacakan di Frontend (`src/lib/trafficTracker.ts`):
   - **Zero UI**: Jangan merender elemen HTML/UI apa pun. Pasang inisialisasi di `App.tsx` (`initSilentTrafficTracker`) serta lacak perpindahan `viewMode` (`trackTrafficViewChange`) dan pembaruan profil pelanggan (`updateTrafficCustomerContext`).
   - **Identitas & Sesi**:
     - `visitor_id` persisten anonim di `localStorage` (`st_traffic_visitor_id`).
     - `session_id` bergulir otomatis setiap 30 menit tidak aktif di `sessionStorage` (`st_traffic_session_id`).
   - **Durasi Kunjungan**:
     - Hitung **`duration_seconds`** (total waktu dinding sejak sesi dimulai) dan **`active_seconds`** (waktu aktif saat tab sedang terlihat / foreground saja, berhenti saat tab di-minimize).
     - Kirim heartbeat periodik ke Supabase (setiap ~25 detik saat aktif) dan lakukan flush final menggunakan `fetch(..., { keepalive: true })` pada event `visibilitychange` (hidden), `pagehide`, dan `beforeunload` agar durasi tetap tercatat meski tab langsung ditutup.
   - **Asal Negara & Lokasi (`country_code`, `country_name`, `region`, `city`, `timezone`)**:
     - Deteksi negara pengunjung via IP geolocation API publik (`https://ipwho.is/` dengan fallback ke `https://ipapi.co/json/`, cache hasilnya di `sessionStorage` agar hemat kuota), dan fallback heuristik dari `Intl.DateTimeFormat().resolvedOptions().timeZone` (misal `Asia/Jakarta` -> `ID / Indonesia`).
   - **Demografi Opsional (`gender`, `age_range`)**:
     - Hanya catat data pihak pertama jika tersedia di parameter URL (`utm_gender`, `gender`, `utm_age`, `age_range`) atau field opsional pada objek `customer` (`gender`, `age_range`, `age`, `birth_year`/`date_of_birth` yang dikonversi menjadi bucket: `<18`, `18-24`, `25-34`, `35-44`, `45-54`, `55+`). Jika tidak tersedia, simpan `'unknown'` (jangan menebak).
   - **Metadata Teknis**: `entry_path`, `current_path`, `visited_paths` (JSONB array), `page_views`, `referrer`, `utm_source`, `utm_medium`, `utm_campaign`, `device_type` (`mobile`/`tablet`/`desktop`), `browser`, `os`, `screen_resolution`, `language`.

2. Migrasi SQL Supabase (`20261208_create_web_traffic_analytics.sql`):
   - Buat tabel `public.web_traffic_sessions` dengan indeks pada `started_at`, `visitor_id`, `country_code`, `gender`, dan `age_range`.
   - Aktifkan **Row Level Security (RLS)**: Jangan beri akses SELECT langsung ke role `anon` (melindungi privasi data trafik di sisi klien); sediakan akses melalui 2 fungsi `SECURITY DEFINER` RPC:
     1) `public.track_traffic_session(...)` untuk upsert sesi awal / pageview / geo / demografi.
     2) `public.track_traffic_heartbeat(...)` untuk memperbarui `last_seen_at`, `duration_seconds`, `active_seconds`, `current_path`, `page_views`, dan `visited_paths`.
   - Berikan `GRANT EXECUTE` pada kedua RPC tersebut untuk role `anon` dan `authenticated`.
   - Buat 6 SQL Views analitik siap query di Supabase Dashboard / Admin POS:
     - `v_traffic_hourly` (pengunjung unik, total sesi, page views, rata-rata durasi per jam)
     - `v_traffic_daily` (statistik harian)
     - `v_traffic_monthly` (statistik bulanan)
     - `v_traffic_by_country` (rincian per negara)
     - `v_traffic_by_gender` (rincian per gender)
     - `v_traffic_by_age_range` (rincian per rentang usia)
```

---

## Bagian 10: Urutan Eksekusi Prompt & Checklist Anti-Bug

Jika Anda membangun proyek ini dari awal secara bertahap bersama AI, gunakan urutan prompt berikut agar dependensi antar modul rapi dan bebas konflik:

1. **Langkah 1 — Pondasi & Database**: Jalankan Prompt **Bagian 1** + **Bagian 2** + **Bagian 3** (membuat `index.html`, `package.json`, `types.ts`, `supabase.ts`, `storeCache.ts`, `storage.ts`, `utils.ts`, dan seluruh skrip migrasi SQL).
2. **Langkah 2 — Gerbang Pelanggan & Katalog Toko**: Jalankan Prompt **Bagian 4** + **Bagian 5** (`CustomerValidation`, `Navbar` dengan floating pop-up modal, `ProductCard`, `ProductDetailModal`, `CartDrawer`, `CheckoutModal`, `WhatsAppChatModal`, `ResellerModal`, dan `App.tsx`).
3. **Langkah 3 — Fitur Ekosistem Anabul**: Jalankan Prompt **Bagian 6** (`LostAndFoundPage` + `PublicPetTagPage` + `PetBioSection` + `gpsWhatsApp.ts`), lalu **Bagian 7** (`AnabulPassportPage` + `PublicAnabulPassportPage`), dan **Bagian 8** (`ThankYouNotePage`).
4. **Langkah 4 — Analitik Latar Belakang**: Jalankan Prompt **Bagian 9** (`trafficTracker.ts` + migrasi `web_traffic_analytics.sql` + wiring di `App.tsx`).

### Checklist Anti-Bug Wajib Saat Memeriksa Hasil AI
- [ ] **Pop-Up Modal Navbar**: Pastikan modal pilihan *Self-Service Shop* (Lost & Found / Anabul Passport) dirender di luar elemen `<header>` yang memakai `backdrop-blur-md`, agar posisinya selalu terpusat sempurna di viewport (`fixed inset-0`), bukan terpotong di dalam tinggi header.
- [ ] **One-Time GPS di iOS Safari**: Pastikan `navigator.geolocation.getCurrentPosition()` dipanggil **secara sinkron** di dalam klik tombol WhatsApp tanpa `await` sebelumnya, agar browser mobile tidak membuang *user-gesture context*.
- [ ] **Isolasi Lost & Found vs Anabul Passport**:
  - Lost & Found: `enable_gps_sharing` default **`false` (OFF)**, `show_pet_details` default **`false` (OFF)**, menampilkan *Tombol Darurat*, pill temperamen, dan teks lengkung SVG.
  - Anabul Passport: `passport_enable_gps_sharing` default **`true` (ON)**, `<PetBioSection />` **selalu tampil** tanpa toggle di atas kartu `"Contact my Owner"`, tanpa tombol darurat/temperamen/teks lengkung SVG, dan link terpisah di `passport_link`.
- [ ] **Anti-Terjemahan Nama Anabul**: Pastikan tag `<h1>` nama anabul memiliki `translate="no" className="notranslate"`.
- [ ] **Kuota `localStorage`**: Pastikan penyimpanan objek `customer` dan `cart` selalu melewati `storage.ts` agar Base64 foto produk/anabul tidak memicu `QuotaExceededError`.
- [ ] **Zero UI Traffic Tracker**: Pastikan `trafficTracker.ts` tidak menampilkan indikator, toast, atau badge apa pun di antarmuka pengguna.
