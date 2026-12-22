# Aurora Krem Emas Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Admin, halaman pelanggan, dan halaman hasil pindai QR memakai gaya Aurora Krem Emas, lima aturan jarak, dan branded loader.

**Architecture:** Token warna dan latar `.aurora` di `src/index.css`. Komponen bersama (tombol, isian, kartu, dialog, galat) di `src/components/ui.tsx`. Loader di `src/components/BrandLoader.tsx`. Setiap halaman lalu disapu agar hanya memakai komponen itu dan skala 8/16/24. Pemeriksa statis `scripts/ui-check.mjs` menjadi "tes" yang gagal dulu lalu lulus per kelompok berkas.

**Tech Stack:** React 19, Tailwind v4 (`@theme`), Vite 8, TypeScript. Tanpa dependensi baru.

**Spec:** `docs/superpowers/specs/2026-12-22-aurora-krem-emas-design.md`

## Global Constraints

- Jarak, padding, margin, dan gap hanya 0, 8, 16, 24 px (Tailwind `0`, `2`, `4`, `6`). Di dalam kelompok `gap-2`, antar kelompok `gap-6`.
- Tepi halaman `px-4` di HP, `md:px-6` di layar lebar. Padding kartu `p-4 md:p-6`, sama di semua sisi.
- Tombol dan isian `min-h-12` (48 px). Antar tombol `gap-2`.
- Warna dari token spec: cream `#FBF8F1`, line `#E8DDBF`, green `#006039`, green-deep `#00452A`, green-soft `#CFE3D6`, gold `#C9A14A`, gold-text `#7A5B16`, gold-soft `#F1E4C2`, on-green `#F6E7B8`, text `#14231B`, text-muted `#4F5B53`.
- Teks memenuhi kontras WCAG AA 4.5:1.
- Huruf: Plus Jakarta Sans (judul dan isi), JetBrains Mono (angka, SKU, ID), Caveat hanya untuk teks melengkung Lost & Found. Fredoka dihapus.
- Hormati `prefers-reduced-motion`. Tanpa animasi latar dan tanpa `backdrop-filter`.
- Dokumen cetak tetap putih-hitam: `documents.tsx`, `PagedDocument.tsx`, `ReceiptPage.tsx`, `ConsignmentPage.tsx`, `AdminPrint.tsx`. Hanya loader-nya yang diganti.
- Tidak ada perubahan database, izin, atau alur.

## Review Focus

1. Label tombol panjang di layar 360 px (misalnya "Persetujuan diskon", "Tambah pelanggan") harus turun baris atau menyusut, bukan membuat halaman melebar. Dicek di Task 3, 4, 6, 7, 8.
2. Toko tanpa logo, atau URL logo rusak: loader memakai monogram "ST" dan tidak menampilkan gambar rusak. Dicek di Task 2.
3. Jaringan lambat: loader terlihat selama memuat, dan ketukan kedua pada tombol simpan saat proses berjalan tidak mengirim ulang. Dicek di Task 3 (checkout) dan Task 7 (kasir).
4. Pengguna dengan "kurangi animasi": cincin loader tidak berputar. Dicek di Task 2.
5. Mencetak struk atau dokumen dari admin: latar Aurora dan bayangan tidak ikut tercetak. Dicek di Task 7.

---

### Task 1: Pemeriksa gaya statis

**Files:**
- Create: `scripts/ui-check.mjs`

**Interfaces:**
- Produces: `node scripts/ui-check.mjs [berkas...]`. Tanpa argumen, memeriksa semua `src/**/*.tsx`. Keluar dengan kode 1 dan daftar `berkas:baris: aturan` jika ada pelanggaran.

- [ ] **Step 1: Tulis pemeriksa dengan aturan berikut**
  - Kelas jarak (`p`, `px`, `py`, `pt`, `pb`, `pl`, `pr`, `m*`, `gap`, `gap-x`, `gap-y`, `space-x`, `space-y`) dengan nilai selain `0`, `2`, `4`, `6`, `auto`, atau `px` adalah pelanggaran, termasuk awalan responsif dan nilai negatif.
  - `min-h-10`, `min-h-11`, `h-10`, `h-11` pada baris yang memuat `<button`, `<input`, `<select`, atau `btn` adalah pelanggaran.
  - Kelas lama `sketch-`, `border-ink`, `font-display`, `comic-yellow`, `bg-sketch`, `pet-border`, `terracotta`, `rounded-[28px]` adalah pelanggaran.
  - Teks `>Memuat` atau `'Memuat` di luar prop `label=` adalah pelanggaran.
  - Berkas cetak di Global Constraints hanya diperiksa untuk aturan `Memuat`.

- [ ] **Step 2: Jalankan dan pastikan gagal**

  Run: `node scripts/ui-check.mjs`
  Expected: keluar dengan kode 1 dan ratusan pelanggaran.

### Task 2: Dasar gaya, komponen bersama, dan loader

**Files:**
- Modify: `src/index.css`, `index.html`, `src/components/ui.tsx`, `src/lib/store.ts`
- Create: `src/components/BrandLoader.tsx`, `src/lib/brand.ts`

**Interfaces:**
- Produces di `ui.tsx`: konstanta string `btn`, `btnPrimary`, `btnDanger`, `input`, `card`. Komponen `Labeled` (gap-2), `ErrorLine`, `Modal` (bergaya `card`), `PageTitle({ children })`.
- Produces di `BrandLoader.tsx`: `BrandLoader({ label: string; className?: string })` dengan `role="status"`; `Spinner({ className?: string })`, ikon 16 px `aria-hidden`; `BusyText({ busy: boolean; idle: string; working: string })` yang menampilkan `Spinner` dan `working` saat `busy`.
- Produces di `brand.ts`: `getBrandLogo(): string | null` dan `setBrandLogo(url: string | null): void`, disimpan di localStorage dengan kunci `st_brand_logo`.
- Produces di CSS: utilitas `.aurora` (latar halaman), `.loader-ring` (cincin conic hijau-emas berputar), dan `@media print` yang menghapus latar dan bayangan.

- [ ] **Step 1: Token warna di `@theme`** sesuai Global Constraints. Hapus token Sketchbook dan Warm Paper setelah Task 9. Untuk sementara, alihkan `.sketch-card`, `.sketch-card-sm`, `.sketch-panel`, dan `.sketch-press` ke gaya `card`.
- [ ] **Step 2: Latar `.aurora`**: empat `radial-gradient` (green-soft dan gold-soft) di atas cream. Hapus Fredoka dari URL Google Fonts di `index.html`. Arahkan `--font-display` ke Plus Jakarta Sans.
- [ ] **Step 3: Komponen `ui.tsx`.** `btnPrimary` memakai gradasi green → green-deep dengan teks on-green. `btn` putih dengan garis line dan teks green. Semua tombol `min-h-12 rounded-full px-4 gap-2`. `input` setinggi `min-h-12` dengan fokus cincin green.
- [ ] **Step 4: `BrandLoader`.** Tampilkan `getBrandLogo()` di dalam `.loader-ring` (48 px). Jika logo kosong atau `onError`, tampilkan monogram "ST". `store.ts` memanggil `setBrandLogo` setelah membaca `store_logo_url`. Dengan `prefers-reduced-motion: reduce`, putaran diganti denyut opasitas.
- [ ] **Step 5: Verifikasi**

  Run: `npx tsc --noEmit && node scripts/ui-check.mjs src/components/ui.tsx src/components/BrandLoader.tsx`
  Expected: keduanya lulus tanpa pelanggaran.

  Di browser (halaman mana pun yang memakai `BrandLoader`):
  - logo kosong menampilkan "ST";
  - URL logo rusak juga menampilkan "ST";
  - dengan reduced motion diemulasikan, `getComputedStyle(ring).animationName` bukan animasi putar.

### Task 3: Halaman toko

**Files:**
- Modify: `src/pages/StorefrontHome.tsx`, `src/components/store/*.tsx`, `src/pages/ResellerSignup.tsx`, `src/components/ResellerPanel.tsx`, `src/pages/NotFound.tsx`, `src/app/App.tsx` (fallback loader)

**Interfaces:**
- Consumes: semua yang dihasilkan Task 2.

- [ ] **Step 1: Sapu berkas di atas.** Pembungkus halaman memakai `aurora`. Kartu produk memakai `card`, dan setiap layar punya satu `btnPrimary`. Semua "Memuat…" diganti `BrandLoader`. Tombol tambah ke keranjang, checkout, dan kirim memakai `BusyText` dan `disabled={busy}`.
- [ ] **Step 2: Verifikasi**

  Run: `node scripts/ui-check.mjs src/pages/StorefrontHome.tsx src/components/store src/pages/ResellerSignup.tsx src/components/ResellerPanel.tsx src/pages/NotFound.tsx && npx tsc --noEmit`
  Expected: lulus.

  Di browser dengan backend uji, di 360 px dan 1280 px:
  - `document.documentElement.scrollWidth` sama dengan lebar layar;
  - semua `button` dan `a[class*=min-h-12]` yang terlihat memiliki tinggi 48 px atau lebih;
  - saat checkout diperlambat, klik ganda mengirim satu pesanan saja.

### Task 4: Halaman anabul pelanggan dan hasil pindai QR

**Files:**
- Modify: `src/pages/MyPets.tsx`, `src/components/PetEditor.tsx`, `src/components/MediaUploader.tsx`, `src/pages/PetPortal.tsx`, `src/pages/PublicPetPage.tsx`, `src/pages/ConsignmentPage.tsx` (loader saja)

- [ ] **Step 1: Sapu berkas.** Ganti warna Warm Paper dengan token baru. Tombol WhatsApp di halaman QR tetap `btnPrimary` yang paling menonjol, dan teks melengkung Caveat tetap dipakai.
- [ ] **Step 2: Verifikasi**

  Gunakan perintah ui-check dan tsc yang sama untuk berkas di atas, lalu cek di browser di 360 px untuk `/anabul`, `/pet`, `/t/<token>` (Lost & Found), dan `/t/<token>` saat Passport aktif. Halaman tidak boleh melebar, dan tombol setinggi 48 px atau lebih.

### Task 5: Pull request pertama (pelanggan)

- [ ] **Step 1:** Jalankan `npm run build` dan build varian `/mydemo`. Keduanya harus bersih.
- [ ] **Step 2:** Push ke cabang `mydemo` sesuai alur biasa, lalu minta pemilik meninjau dan menggabungkan.

### Task 6: Kerangka admin, login, undangan, dan role

**Files:**
- Modify: `src/pages/AdminShell.tsx`, `src/pages/AdminLogin.tsx`, `src/pages/AdminInvite.tsx`, `src/pages/AdminRoles.tsx`, `src/components/AdminAccounts.tsx`, `src/components/PermissionMatrix.tsx`, `src/components/DiscountApprovals.tsx`, `src/app/RequireAdmin.tsx`

- [ ] **Step 1: Sapu berkas.** Kerangka admin memakai `aurora`, bilah atas dan samping berwarna putih dengan garis line, dan menu aktif memakai `bg-green text-on-green`. Navigasi samping HP yang bisa digeser tetap ada, dengan tinggi item 48 px.
- [ ] **Step 2: Verifikasi** dengan ui-check dan tsc untuk berkas di atas. Di browser di 360 px, label "Persetujuan diskon" tidak membuat halaman melebar.

### Task 7: Kasir, pesanan, dan pengemasan

**Files:**
- Modify: `src/pages/AdminPos.tsx`, `src/pages/AdminOrders.tsx`, `src/components/PackingDialog.tsx`

- [ ] **Step 1: Sapu berkas.** Tombol bayar dan simpan memakai `BusyText`.
- [ ] **Step 2: Verifikasi** dengan ui-check dan tsc. Di browser dengan backend uji:
  - klik ganda pada bayar menghasilkan satu pesanan saja;
  - di pratinjau cetak struk dari halaman pesanan, `getComputedStyle(document.body).backgroundImage` bernilai `none` saat media print diemulasikan.

### Task 8: Katalog, toko, konsinyasi, pelanggan, dan anabul admin

**Files:**
- Modify: `src/pages/AdminCatalog.tsx`, `src/pages/AdminStore.tsx`, `src/pages/AdminConsignment.tsx`, `src/components/ConsignmentForms.tsx`, `src/pages/AdminCustomers.tsx`, `src/pages/AdminPets.tsx`

- [ ] **Step 1: Sapu berkas.** Tombol aksi di tabel (Ubah nama, Ubah telepon) dibuat setinggi 48 px dengan `gap-2`. Tabel tetap bisa digeser ke samping di HP.
- [ ] **Step 2: Verifikasi** dengan ui-check dan tsc, lalu cek di browser di 360 px dan 1280 px.

### Task 9: Bersih-bersih dan pull request kedua

- [ ] **Step 1:** Hapus pengalihan `.sketch-*` dan token lama dari `index.css`.
- [ ] **Step 2: Verifikasi seluruh proyek**

  Run: `node scripts/ui-check.mjs && npm run build`
  Expected: nol pelanggaran, dan build bersih (termasuk varian `/mydemo`).
- [ ] **Step 3:** Catat perubahan dari blueprint 1.3 di `SHORTTAIL_IMPLEMENTATION_STATUS.md`. Push ke cabang `mydemo`, lalu minta pemilik meninjau dan menggabungkan.
