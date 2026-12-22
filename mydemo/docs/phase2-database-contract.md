# Fase 2 — Kontrak Database dan Rencana Migrasi

**Status:** READY FOR REVIEW (desain + draf). **Tidak ada SQL yang dijalankan** di database mana pun.
**Sumber:** `doc/ShortTail_Unified_FullStack_Master_Prompt_V2_Updated.md` (bagian 2, 3.5, 3.6, 3.9, 3.10, 3.10A, 3.11).

---

## 1. Yang sudah diverifikasi dan yang belum

| Label | Isi |
|---|---|
| VERIFIED | Draf migrasi lolos 33 uji di Postgres lokal (pglite) dengan stub `auth` dan `public.customers`/`products`/`product_variants`. Migrasi dijalankan dua kali tanpa error (idempotent). |
| VERIFIED | Tidak ada kolom JSON/JSONB di schema `public` hasil migrasi. |
| UNKNOWN | Skema live Supabase. Project dev belum dibuat, jadi tabel `customers`, `products`, `orders`, dan kebijakan RLS yang sudah ada belum bisa diaudit. |
| UNKNOWN | Default grant Supabase (`anon`/`authenticated` pada tabel `public`). Pengujian lokal memakai grant eksplisit. |
| NOT VERIFIED | Trigger `on_auth_user_created` di `auth.users` pada Supabase. Perlu dicek sebelum dibuat, karena dokumen meminta pengecekan trigger yang sudah ada. |

Batas uji: pglite adalah Postgres asli, tetapi bukan Supabase. Peran `anon`, `authenticated`, fungsi `auth.uid()`, dan `auth.users` di-stub. Hasil ini membuktikan logika RLS dan constraint, bukan perilaku Supabase Auth penuh.

---

## 2. Peta tabel

Status: **DRAFT** = ada di file migrasi. **DESAIN** = didokumentasikan, belum ditulis. **BERGANTUNG** = perlu tabel katalog yang belum diverifikasi.

### 2.1 Identitas dan akses (DRAFT, `20261221000100`)

| Tabel | Isi | Catatan |
|---|---|---|
| `profiles` | 1 baris per `auth.users` | `role` ∈ owner/admin/cashier/customer (legacy). Pengguna baru = `customer`. |
| `admin_roles` | 3 role tetap | `code` ∈ master_admin/supervisor_admin/staff_admin |
| `admin_permissions` | 47 permission | Seed dari katalog bagian 3.10A. `code = module.action` dijaga CHECK. |
| `admin_user_roles` | Penugasan role | Satu role aktif per user (indeks unik parsial). |
| `admin_role_permissions` | Grant eksplisit | Tidak ada grant = tolak. |
| `admin_audit_logs` | Audit aksi admin | Append-only. Insert hanya lewat fungsi trusted. |
| `admin_permission_change_logs` | Riwayat grant/revoke | Append-only. |

Fungsi: `is_active_admin()`, `has_admin_permission(code)`. Keduanya `SECURITY DEFINER`, `search_path = ''`, dan hanya `EXECUTE` untuk `authenticated`.

### 2.2 Customer dan link auth (DRAFT, `20261221000200`)

Tambahan pada `customers` (additive, tanpa backfill):
- `auth_user_id` (unik, nullable, FK ke `auth.users`)
- `phone_normalized` (format `628` + 8–11 digit, nullable)
- `phone_verification_status` ∈ unverified/manually_verified/otp_verified (default `unverified`)
- `phone_verified_at`, `updated_at`

**Sengaja tidak dibuat:** unique index pada `phone_normalized`, `NOT NULL` pada telepon, dan backfill. Semuanya menunggu audit duplikat.

### 2.3 Tamu dan keranjang (DRAFT, `20261221000300`, butuh katalog)

| Tabel | Isi | Constraint kunci |
|---|---|---|
| `store_visitors` | Hash token acak, bukan token mentah | `visitor_token_hash` unik, `expires_at > first_seen_at` |
| `shopping_carts` | Keranjang tamu atau customer | Satu cart aktif per visitor, per customer, dan per auth user (indeks unik parsial) |
| `shopping_cart_items` | Baris keranjang | `quantity > 0`; unik `(cart_id, product_id, variant_key)` dengan `variant_key` generated agar NULL dianggap sama |

### 2.4 Belum didraf (DESAIN, menunggu persetujuan fase berikutnya)

Sesuai blueprint 3.1–3.8 dan 3.11. Setiap grup perlu audit skema live sebelum draf:

- **Pengaturan toko** (`store_settings`, `store_payment_methods`, `shipping_methods`, `shipping_method_rates`): tabel rate per provinsi, kota, layanan, dan band berat.
- **Katalog** (`categories`, `products`, `product_variants`): aturan stok parent dan variant harus konsisten (blueprint 3.4).
- **Pesanan** (`orders`, `order_items`, `order_payments`, `order_item_discounts`, `order_promotions`, `packing_batches`, `packing_batch_items`).
- **Reseller dan konsinyasi** (`reseller_registrations`, `consignments`, `consignment_batches`, `consignment_items`, `consignment_sales`, `consignment_sale_items`, `consignment_sale_commissions`, `reseller_special_prices`, `reseller_special_commissions`).
- **Pet** (`customer_pets`, `pet_public_links`, `pet_vaccinations`, `pet_allergies`, `pet_medical_notes`, `pet_veterinarian_contacts`). Satu pet = satu baris. Lost & Found dan Passport punya link terpisah.
- **Analitik** (`web_traffic_sessions`, `web_traffic_page_views`, lima view `v_traffic_*`).
- **Audit umum** (`audit_logs`, `audit_log_changes`).

Semua kolom JSON/JSONB pada tabel legacy (`customers.pets`, `customers.pet_links`, `customers.pet_gps_sharing`, dan sejenisnya) masuk daftar migrasi terpisah: buat tabel tujuan, backfill, validasi jumlah baris, baru hapus kolom lama setelah disetujui dan dibackup.

---

## 3. Diagram relasi (inti Fase 2)

```mermaid
erDiagram
  auth_users ||--|| profiles : "1:1"
  auth_users ||--o| customers : "auth_user_id (unik)"
  auth_users ||--o{ admin_user_roles : "user_id"
  admin_roles ||--o{ admin_user_roles : "role_id"
  admin_roles ||--o{ admin_role_permissions : "role_id"
  admin_permissions ||--o{ admin_role_permissions : "permission_id"
  admin_roles ||--o{ admin_permission_change_logs : "role_id"
  customers ||--o{ shopping_carts : "customer_id"
  store_visitors ||--o{ shopping_carts : "visitor_id"
  auth_users ||--o{ shopping_carts : "auth_user_id"
  shopping_carts ||--o{ shopping_cart_items : "cart_id"
  products ||--o{ shopping_cart_items : "product_id"
  product_variants ||--o{ shopping_cart_items : "variant_id"
```

---

## 4. Matriks RLS (inti)

`—` = tidak ada akses. `own` = hanya baris milik sendiri. `admin:<code>` = butuh permission tersebut.

| Tabel | anon | customer (authenticated) | admin dengan permission | Catatan |
|---|---|---|---|---|
| `profiles` | — | SELECT own, UPDATE display_name/avatar_url | — | `role` tidak pernah bisa diubah dari klien |
| `admin_roles` | — | — | SELECT jika admin aktif | |
| `admin_permissions` | — | — | SELECT jika admin aktif | |
| `admin_role_permissions` | — | — | SELECT jika `admin_permissions.view` | Tulis lewat RPC trusted |
| `admin_user_roles` | — | — | SELECT own, atau semua jika `admin_users.view` | Tulis lewat RPC trusted |
| `admin_audit_logs` | — | — | SELECT jika `audit_logs.view` | Append-only |
| `admin_permission_change_logs` | — | — | SELECT jika `audit_logs.view` | Append-only |
| `customers` | — | SELECT own (auth_user_id) | belum didefinisikan | Kebijakan admin yang ada harus diaudit dulu |
| `store_visitors` | — | — | — | Hanya lewat RPC dengan hash token |
| `shopping_carts` | — | SELECT own (auth_user_id atau customer) | belum didefinisikan | Tulis lewat RPC Fase 9 |
| `shopping_cart_items` | — | SELECT own (lewat cart) | belum didefinisikan | Tulis lewat RPC Fase 9 |

Catatan: `anon` tidak mendapat akses ke tabel mana pun di draf ini. Blueprint 3.11B mengizinkan katalog publik dibaca anon, tetapi itu belum didraf karena katalog belum diverifikasi.

---

## 5. RPC dan Edge Function (inventaris, belum diimplementasikan)

Semua fungsi berikut `SECURITY DEFINER`, `search_path` tetap, memvalidasi `auth.uid()`, dan hanya `EXECUTE` untuk role yang diizinkan.

| Fungsi | Fase | Syarat |
|---|---|---|
| `admin_invite_user(email, role_code)` | 3 | Master Admin aktif. Mengirim undangan lewat Supabase Auth dari backend. |
| `admin_assign_role(user_id, role_code)` | 3 | `admin_roles.assign`. Tolak jika target = diri sendiri. |
| `admin_set_active(user_id, is_active)` | 3 | `admin_users.deactivate`. Tolak jika menonaktifkan Master Admin terakhir. |
| `admin_grant_permission(role_code, perm_code)` / `admin_revoke_permission(...)` | 3 | `admin_permissions.manage`. Master Admin dan permission yang dilindungi tidak bisa diubah. |
| `admin_my_permissions()` | 3 | Mengembalikan permission efektif untuk navigasi. |
| `track_traffic_session(...)` | 11 | Anon, dengan validasi ketat. |
| `cart_get_or_create(visitor_token)` | 9 | Memvalidasi hash token. |
| `cart_set_item(visitor_token, product_id, variant_id, qty)` | 9 | Validasi stok dan status produk. |
| `cart_claim(visitor_token)` | 9 | Hanya untuk user yang sudah login. Atomik. |
| `checkout_create_order(idempotency_key, ...)` | 9 | Atomik: order, item, stok, dan cart converted dalam satu transaksi. |

Tidak ada fungsi yang menerima total, harga, atau stok dari browser sebagai sumber kebenaran.

---

## 6. Urutan migrasi

0. Audit live (project dev): schema public KOSONG. Tidak ada data lama yang perlu dijaga.
1. `20261221000100_rbac_profiles.sql`: profil dan RBAC. Tidak bergantung pada tabel bisnis.
2. `20261221000150_base_catalog_customers.sql`: categories, products, product_variants, customers (dasar) dan RLS katalog publik.
3. `20261221000200_customers_auth_link.sql`: link auth dan telepon ternormalisasi untuk customers.
4. Audit duplikat telepon (tidak relevan selama schema kosong), lalu backfill `phone_normalized` (migrasi terpisah).
5. `20261221000300_visitors_and_cart.sql`: butuh products dan product_variants dari langkah 2.
6. `20261221000400_admin_rbac_rpcs.sql`: RPC RBAC.
7. Draf berikutnya sesuai fase.

Setiap langkah dijalankan di project dev dulu. Produksi hanya setelah review dan backup.

---

## 7. Rollback

- **000100:** `drop trigger on_auth_user_created on auth.users;` lalu drop tabel RBAC dan fungsi. Jangan drop `profiles` jika sudah ada data; ekspor dulu. Setelah trigger dihapus, pengguna baru tidak mendapat profil.
- **000200:** drop constraint dan index tambahan. Kolom yang sudah terisi (`auth_user_id`, `phone_normalized`) jangan dihapus tanpa ekspor, karena itu data identitas.
- **000300:** drop tabel keranjang. Aman karena keranjang belum punya data produksi.

Backup sebelum setiap migrasi: `pg_dump` atau snapshot Supabase.

---

## 8. Rencana validasi data

- Jumlah baris `profiles` = jumlah `auth.users`.
- Tidak ada `auth.users` tanpa profil setelah trigger aktif.
- Duplikat `phone_normalized` non-null = 0 sebelum unique index dibuat.
- Format `phone_normalized` hanya `628…`.
- Tidak ada `admin_user_roles` aktif lebih dari satu per user.
- Setiap `admin_role_permissions` mengacu ke role dan permission yang ada.
- Pengujian RLS: anon, customer, staff tanpa grant, staff dengan grant, master, dan admin nonaktif. Skrip ada di `scripts/db/rls-test.mjs`. Jalankan dengan `npm i -D @electric-sql/pglite` lalu `node scripts/db/rls-test.mjs`. Hasil terakhir: 35/35 lulus.

---

## 9. Konflik dalam blueprint (perlu keputusan)

1. **Dua daftar role.** Bagian 3.10 memakai `owner/admin/cashier/customer`. Bagian 3.10A memakai `master_admin/supervisor_admin/staff_admin`. Draf menyimpan keduanya: `profiles.role` untuk legacy, dan RBAC untuk otorisasi.
   - **DISETUJUI:** `owner` → `master_admin` (setelah audit akun), `cashier` → `staff_admin` (hanya permission POS/order yang diperlukan), `customer` → tidak ada baris di `admin_user_roles`.
   - **Belum diputuskan:** `admin` → `supervisor_admin` atau `staff_admin`. Keputusan per akun, tidak boleh ditebak.
   - Pemetaan ini dijalankan sebagai migrasi data di Fase 3, bukan di draf Fase 2.
2. **`orders.source`.** Blueprint meminta `'pos'` untuk order WebStore, tetapi juga meminta sumber yang jelas. Belum ada keputusan nilai baru (misalnya `'web'`). Tidak diubah sebelum laporan kompatibilitas.
3. **Telepon unik.** Blueprint meminta WhatsApp wajib, tetapi melarang merge berdasarkan telepon saja. Unique index ditunda sampai duplikat diselesaikan pemilik.
4. **Stok parent dan variant.** Blueprint 3.4 menyebut aturan konsisten, belum ada tabel yang bisa diuji.
5. **Retensi keranjang tamu.** Blueprint menyarankan 30 hari. Perlu konfirmasi.
6. **Permission Master Admin.** Draf membuat Master Admin lolos semua permission secara implisit. Konfirmasi bahwa ini sesuai dengan "protected system role".
7. **Pembuatan Master Admin pertama.** Harus lewat prosedur satu kali di server. Belum didraf.

---

## 10. Yang belum selesai di Fase 2

- Draf untuk pengaturan toko, katalog, pesanan, reseller, pet, dan analitik.
- Audit skema live (perlu project Supabase dev).
- Generasi tipe TypeScript dari skema.
- Implementasi RPC (Fase 3 dan 9).

---

## 11. Keputusan yang saya minta

1. ~~Pemetaan role legacy~~ **Disetujui** untuk `owner` dan `cashier`. Untuk `admin` masih perlu keputusan per akun.
2. Nilai `orders.source` untuk WebStore.
3. Retensi keranjang tamu: 30 hari atau lainnya.
4. Setujui urutan migrasi di bagian 6, dan setujui bahwa semua SQL dijalankan dulu di project dev.
