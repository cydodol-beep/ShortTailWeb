# Poles Halaman Depan dan Admin — Rencana Implementasi

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Memoles halaman depan toko (pembuka, kolom cari, kartu rata) dan admin (sidebar berkelompok, kepala ponsel satu baris, Beranda berisi ringkasan) dalam gaya Aurora, tanpa mengubah database.

**Architecture:** Logika murni dipisah ke `src/lib/adminModules.ts` dan `src/lib/overview.ts` (tanpa import), supaya bisa diuji langsung dengan Node 24 (type stripping). Tampilan ada di komponen baru `AdminOverview.tsx`, `AdminIcons.tsx`, dan `store/StoreHero.tsx`. Data Beranda memakai RPC yang sudah ada (`order_status_counts`, `low_stock_items`).

**Tech Stack:** React 19, TypeScript, Tailwind v4, react-router 7, supabase-js. Uji memakai skrip Node, `ui-check`, build, dan Playwright CLI (Edge).

**Spec:** `docs/superpowers/specs/2026-12-22-poles-admin-depan-design.md`

## Global Constraints

- Jarak hanya `0`, `2`, `4`, `6` (8/16/24 px). Target sentuh minimal 48 px. `node scripts/ui-check.mjs` harus 0 pelanggaran.
- Tidak ada perubahan database, migrasi, RLS, atau Edge Function. Tidak ada paket npm baru. Tidak ada animasi baru.
- Palet dan font Aurora tetap. Angka, SKU, dan ID tetap `font-mono`.
- Teks bahasa Indonesia. Draf pembuka (disetujui):
  - h1 "Nametag ber-QR untuk anabul Anda"
  - kalimat "Saat anabul hilang, penemunya cukup memindai tag untuk menghubungi Anda. Data vaksin juga bisa disimpan di Paspor Anabul."
  - tombol "Lihat produk"
- Halaman depan di-prerender. Pembuka tidak boleh memakai `window` saat render.
- CSP tanpa skrip inline. SVG inline di JSX boleh.
- Proyek `mydemo` bukan repo git, jadi tidak ada langkah commit. Push dilakukan terpisah dengan izin pemilik.

## Review Focus

1. Staff tanpa `orders.view` atau `inventory.view` tidak melihat blok atau angka Beranda itu, dan tidak ada error RPC tampil. Diuji di Task 3 langkah 5 dengan `kasir@local.test`.
2. Satu RPC Beranda gagal: blok lain tetap tampil dan blok yang gagal menawarkan "Coba lagi". Diuji di Task 3 langkah 5 dengan memutus RPC lewat Playwright `route`.
3. Batas "hari ini" memakai WIB, bukan zona waktu browser. Pesanan 23.30 WIB tidak terhitung hari berikutnya. Diuji di Task 1 (`todayRangeWib`).
4. Nama produk panjang dan produk tanpa foto tidak merusak rata kartu. Diuji di Task 4 langkah 4 dengan data contoh yang memang punya nama sangat panjang.
5. Di 360 px, kepala admin tetap satu baris dan tidak meluber ketika ada permintaan diskon tertunda. Diuji di Task 2 langkah 4.

---

### Task 1: Kelompok menu dan logika Beranda

**Files:**
- Modify: `src/lib/adminModules.ts`
- Create: `src/lib/overview.ts`
- Test: `scripts/admin-home-test.mjs`

**Interfaces:**
- Produces:
  - `AdminModule.group: 'Penjualan' | 'Katalog' | 'Pelanggan' | 'Pengaturan'`
  - `MODULE_GROUPS: readonly ['Penjualan','Katalog','Pelanggan','Pengaturan']`
  - `groupModules(mods: AdminModule[]): { group: string; items: AdminModule[] }[]`, yang membuang kelompok kosong dan menjaga urutan `MODULE_GROUPS`
  - `todayRangeWib(now: Date): { from: string; to: string }`, berupa ISO UTC dari 00.00 WIB hari ini sampai 00.00 WIB besok
  - `sumCounts(rows: {status_name: string; order_count: number|string}[], statuses?: string[]): number`, yang menjumlah semua baris atau hanya status yang diminta
  - `UNPAID_STATUSES = ['quot/unpaid','pending']`

- [ ] **Step 1: Tulis uji `scripts/admin-home-test.mjs`.**
  - Import dari `../src/lib/adminModules.ts` dan `../src/lib/overview.ts`.
  - Pakai `node:assert/strict`.
  - Pernyataan yang harus benar:
    - Urutan `MODULES.map(m=>m.path)` sama dengan `['kasir','pesanan','konsinyasi','produk','kategori','stok','pelanggan','anabul','pengaturan','pengiriman','admin-roles','audit']`.
    - Setiap modul punya `group` yang ada di `MODULE_GROUPS`.
    - `groupModules(MODULES.filter(m=>['kasir','pelanggan'].includes(m.path)))` menghasilkan `[{group:'Penjualan',items:[kasir]},{group:'Pelanggan',items:[pelanggan]}]`.
    - `groupModules([])` menghasilkan `[]`.
    - `todayRangeWib(new Date('2026-12-22T16:30:00Z'))` (23.30 WIB) menghasilkan `{from:'2026-12-21T17:00:00.000Z', to:'2026-12-22T17:00:00.000Z'}`.
    - `todayRangeWib(new Date('2026-12-22T17:00:00Z'))` menghasilkan `from '2026-12-22T17:00:00.000Z'`.
    - `sumCounts([{status_name:'pending',order_count:'2'},{status_name:'paid',order_count:3}])` menghasilkan `5`.
    - Dengan `UNPAID_STATUSES`, hasilnya `2`.
    - `sumCounts([])` menghasilkan `0`.
  - Cetak `OK n` lalu keluar dengan kode 0.
- [ ] **Step 2:** Jalankan `node scripts/admin-home-test.mjs`. Diharapkan GAGAL dengan pesan modul `overview.ts` tidak ditemukan.
- [ ] **Step 3:** Tambahkan `group` dan susun ulang `MODULES` sesuai urutan di atas. Tambahkan `MODULE_GROUPS` dan `groupModules`. Buat `overview.ts` berisi `todayRangeWib` (WIB = UTC+7 tetap, tanpa DST), `sumCounts`, dan `UNPAID_STATUSES`.
- [ ] **Step 4:** Jalankan uji. Diharapkan keluar `OK`. Lalu jalankan `npx tsc --noEmit`. Diharapkan exit 0, artinya `PermissionMatrix` tetap jalan dengan urutan baru.

### Task 2: Kerangka admin (sidebar, ikon, kepala ponsel)

**Files:**
- Create: `src/components/AdminIcons.tsx`
- Modify: `src/pages/AdminShell.tsx`, `src/components/DiscountApprovals.tsx`

**Interfaces:**
- Consumes: `groupModules`, `MODULES` (Task 1)
- Produces:
  - `AdminIcon({ name, className? }: { name: AdminIconName; className?: string })`, SVG garis 24×24, `stroke="currentColor"`, `aria-hidden`
  - `AdminIconName = 'home' | 'kasir' | 'pesanan' | 'konsinyasi' | 'produk' | 'kategori' | 'stok' | 'pelanggan' | 'anabul' | 'pengaturan' | 'pengiriman' | 'admin-roles' | 'audit' | 'logout' | 'approval'`. Kunci ikon modul sama dengan `path`.

- [ ] **Step 1: Ubah sidebar.** Di layar `md` ke atas, sidebar berupa `<nav>` sticky (`md:sticky md:top-0 md:h-dvh md:overflow-y-auto`).
  - Isinya Beranda, lalu per kelompok: judul kelompok `text-xs font-semibold text-ink-muted` dan `NavItem` dengan ikon.
  - Kepala halaman ikut dalam alur sticky atau sidebar dimulai di bawahnya, supaya tingginya penuh (lihat tangkapan "before-admin-1440": panel putih berhenti di 819 px).
  - Di bawah `md`, menu tetap satu deret geser horizontal dengan ikon dan tanpa judul kelompok.
- [ ] **Step 2: Ubah kepala ponsel (< `md`).**
  - Kepala satu baris: logo "ST" dan tulisan "Admin POS" yang disembunyikan di bawah `sm`, lalu `ApprovalInbox compact`, inisial akun, dan tombol Keluar berupa ikon dengan `aria-label="Keluar"`.
  - Nama, role, dan email hanya tampil mulai `md`.
  - `ApprovalInbox` mendapat prop `compact?: boolean`. Saat `compact` di bawah `md`, tombolnya berupa ikon `approval` berukuran 48 px dengan `aria-label` "Persetujuan diskon" (ditambah ", N permintaan" bila ada) dan badge angka. Di `md` ke atas tetap berupa teks seperti sekarang.
- [ ] **Step 3:** Jalankan `node scripts/ui-check.mjs src/pages/AdminShell.tsx src/components/AdminIcons.tsx src/components/DiscountApprovals.tsx`. Diharapkan 0 pelanggaran. Lalu `npx tsc --noEmit`, diharapkan exit 0.
- [ ] **Step 4: Verifikasi dengan Playwright CLI** (Edge, `http://localhost:5310`, masuk sebagai `uji@local.test`).
  - Di 1440: `nav` setinggi viewport, dan judul empat kelompok tampil.
  - Di 360: tinggi `header` ≤ 72 px dan `document.documentElement.scrollWidth <= 360`.
  - Tangkapan `after-admin-{1440,360}.png`.

### Task 3: Beranda berisi ringkasan

**Files:**
- Create: `src/pages/AdminOverview.tsx`
- Modify: `src/pages/AdminShell.tsx` (route `beranda` memakai `AdminOverview`, dan `Overview` lama dihapus)

**Interfaces:**
- Consumes: `todayRangeWib`, `sumCounts`, `UNPAID_STATUSES` (Task 1), `AdminIcon` (Task 2), `useAuth().can`, `supabase`
- Produces: `export function AdminOverview(): JSX.Element`

- [ ] **Step 1: Kerangka halaman.**
  - h1 "Beranda" dan tanggal hari ini memakai `Intl.DateTimeFormat('id-ID',{dateStyle:'full',timeZone:'Asia/Jakarta'})`.
  - Kisi blok: `grid gap-4 sm:grid-cols-2 lg:grid-cols-3`.
- [ ] **Step 2: Blok dan izin.**
  - "Pesanan hari ini" (`orders.view`): `order_status_counts({p_from,p_to})` dari `todayRangeWib(new Date())`, lalu `sumCounts`. Tautan "Lihat pesanan" ke `/admin/pesanan`.
  - "Belum lunas" (`orders.view`): `order_status_counts({})`, lalu `sumCounts(rows, UNPAID_STATUSES)`. Tautan ke `/admin/pesanan`.
  - "Stok rendah" (`inventory.view`): `low_stock_items({p_threshold:5})`. Tampilkan jumlah dan 5 baris pertama dalam bentuk `item_name (item_stock)`. Tautan ke `/admin/stok`.
  - Pintasan Buka Kasir (`pos.access`), Produk (`products.view`), dan Pelanggan (`customers.view`), memakai kelas `btn`.
  - Admin tanpa satu pun izin di atas melihat teks "Belum ada menu untuk akun Anda. Hubungi Master Admin."
- [ ] **Step 3: Pemuatan dan galat.**
  - Setiap blok dimuat sendiri dan bersamaan.
  - Saat memuat, angka berisi "–" dengan `aria-busy="true"`.
  - Kalau gagal, tampilkan satu baris "Data belum bisa dimuat." dan tombol "Coba lagi" yang hanya memuat ulang blok itu.
  - Angka memakai `font-mono tabular-nums text-3xl`.
- [ ] **Step 4:** Jalankan `ui-check` untuk `AdminOverview.tsx` (diharapkan 0) dan `npx tsc --noEmit` (diharapkan exit 0).
- [ ] **Step 5: Verifikasi dengan Playwright CLI.**
  - **Master:** ketiga blok tampil berisi angka, dan jumlah stok rendah sama dengan halaman `/admin/stok` (batas 5).
  - **`kasir@local.test` (staff_admin):** blok yang izinnya tidak dimiliki tidak tampil.
  - **RPC gagal:** `playwright-cli route "**/rpc/low_stock_items" --status=500`, lalu muat ulang. Hanya blok Stok rendah yang menampilkan "Coba lagi", blok lain tetap berangka.
  - Tangkapan `after-beranda-{1440,390}.png`.

### Task 4: Halaman depan (pembuka, cari, kartu)

**Files:**
- Create: `src/components/store/StoreHero.tsx`
- Modify: `src/pages/StorefrontHome.tsx`, `src/components/store/products.tsx`

**Interfaces:**
- Produces: `StoreHero({ onShop }: { onShop: () => void })`. Isinya h1, kalimat, tombol `primaryBtn` "Lihat produk", dan ilustrasi SVG tag bulat ber-QR (`aria-hidden`, warna `green`, `gold`, dan `cream` lewat kelas Tailwind).

- [ ] **Step 1: Pembuka.**
  - Teks persis seperti di Global Constraints.
  - Tata letak `md:grid md:grid-cols-[1fr_auto]`. Di ponsel, ilustrasi berada di bawah teks dengan lebar sekitar 160 px.
  - `onShop` menggulir ke `<section id="produk">` dengan `scrollIntoView({behavior: reduce ? 'auto' : 'smooth'})`, dengan `reduce` dibaca dari `matchMedia('(prefers-reduced-motion: reduce)')` saat diklik (bukan saat render).
  - Judul lama menjadi `<h2>` di atas kategori, di dalam `section#produk`.
- [ ] **Step 2: Kolom cari.**
  - `label` menjadi wadah flex `rounded-full bg-white min-h-12 px-4 gap-2 items-center`, berisi ikon dan `input` tanpa latar dan tanpa padding kiri, dengan `flex-1`.
  - Fokus terlihat lewat `focus-within:ring`.
- [ ] **Step 3: Kartu produk.**
  - Baris badge diberi `min-h-6`. Nama memakai `line-clamp-2` dengan `min-h-[2lh]`. Baris SKU memakai `truncate`.
  - Harga tetap `mt-auto`, supaya harga dan tombol sejajar.
  - Kalau `min-h-[2lh]` ditolak `ui-check`, pakai `min-h-12`.
- [ ] **Step 4: Verifikasi.**
  - `ui-check` untuk ketiga berkas, diharapkan 0.
  - `npm run build`, diharapkan exit 0. Lalu `grep -c "Nametag ber-QR untuk anabul Anda" dist/index.html`, diharapkan ≥ 1.
  - Dengan Playwright, di 1440 dan 390: titik atas tombol "+ Keranjang" pada kartu baris pertama selisihnya ≤ 1 px; teks placeholder cari tidak bertumpuk dengan ikon (`input.getBoundingClientRect().left` ≥ ikon `.right`); klik "Lihat produk" membuat `#produk` terlihat.
  - Tangkapan `after-home-{1440,390}.png`.

### Task 5: Audit pedoman dan regresi

**Files:**
- Modify: berkas dari Task 2–4 sesuai temuan.

- [ ] **Step 1:** Jalankan skill `web-design-guidelines` pada `AdminShell.tsx`, `AdminOverview.tsx`, `AdminIcons.tsx`, `DiscountApprovals.tsx`, `StorefrontHome.tsx`, `StoreHero.tsx`, dan `products.tsx`. Perbaiki semua temuan, atau catat alasan bila sengaja dibiarkan.
- [ ] **Step 2:** Tinjau kembali dengan aturan `design-taste-frontend` dan bagian Anti-AI-slop dari image-to-code (tanpa kartu di dalam kartu, tanpa badge atau glow berlebih), dengan membandingkan tangkapan sebelum dan sesudah.
- [ ] **Step 3: Tampilan.** Untuk `/` dan `/admin/beranda` di 360, 390, 768, 1024, dan 1440: `scrollWidth <= innerWidth`, ada satu `h1`, dan tidak ada error di konsol.
- [ ] **Step 4: Regresi.**
  - Tamu menambah barang ke keranjang, lalu checkout meminta login.
  - Di `/admin/kasir`, klik produk menambah ke keranjang kasir.
  - Tab dari awal halaman mencapai tombol "Lihat produk" dan menu sidebar dengan garis fokus terlihat.
- [ ] **Step 5: Akhir.**
  - `node scripts/ui-check.mjs` (semua berkas) 0 pelanggaran.
  - `npm run build` exit 0.
  - `node scripts/admin-home-test.mjs` OK.
  - `node --no-warnings scripts/vercel-headers-test.mjs` tetap lulus.
