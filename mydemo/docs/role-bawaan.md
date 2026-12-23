# Izin bawaan per role dan izin Hapus pesanan (migrasi 1700)

Migrasi: `supabase/migrations/20261221001700_role_defaults_order_delete.sql`
Uji: `scripts/db/role-defaults-test.mjs` (26 cek)

## Apa yang berubah

**Hapus pesanan punya izin sendiri.**
- Batalkan tetap memakai `orders.cancel`.
- Hapus permanen memakai izin baru `orders.delete`, yang ditandai sensitif. Di matriks izin ini hanya muncul di level **Penuh**.
- Pesanan yang sudah dibayar tetap butuh `orders.refund` juga.
- Izin baru ini tidak diberikan ke role mana pun. Master Admin tetap bisa menghapus karena memegang semua izin.

**Izin bawaan per role.** Setiap role punya daftar izin bawaan di tabel `admin_role_default_permissions`. Admin yang ditugaskan ke sebuah role langsung memakai izin role itu.

| Role | Kelola | Lihat saja |
|---|---|---|
| Staff Kasir | Kasir; Pesanan (dengan Batalkan, tanpa Hapus); Pelanggan (tanpa hapus) | Produk, Kategori, Stok rendah, Pengiriman |
| Staff Anabul | Anabul (tanpa hapus) | Pelanggan |
| Supervisor | Semua menu operasional + persetujuan diskon | Admin & role, Audit log |
| Staff Admin | Produk, Kategori, Stok rendah, Pelanggan | Pesanan, Pengiriman |

Supervisor tidak mendapat izin refund, Hapus pesanan, settlement konsinyasi, atau izin untuk mengubah admin dan matriks.

**Pengisian otomatis saat migrasi dijalankan.**
- Role yang **belum pernah diubah** lewat matriks langsung disamakan dengan isi bawaannya.
- Role yang **pernah diubah** Master tidak disentuh.
- Menjalankan migrasi ulang tidak menimpa pilihan Master.

**Tombol "Pakai bawaan [role]"** ada di halaman Admin & role, di atas matriks:
- Hanya tampil untuk pemegang izin mengubah matriks.
- Selalu meminta konfirmasi.
- Setiap izin yang ditambah atau dicabut dicatat di log perubahan izin, dan pemakaiannya tercatat di audit log sebagai `permission.defaults_applied`.

## Cara pasang (dikerjakan pemilik)

1. Supabase dashboard → SQL Editor. Tempel seluruh isi `20261221001700_role_defaults_order_delete.sql`, lalu Run.
2. Push kode, lalu gabungkan PR ke `main` agar Vercel membangun ulang.
3. Buka Admin & role dan periksa matriks:
   - Role yang belum pernah Anda ubah sudah terisi bawaan.
   - Untuk role yang pernah Anda ubah, klik "Pakai bawaan [role]" bila ingin menyamakannya.

## Cek setelah dipasang

Jalankan di SQL Editor:

```sql
select r.name, count(*) from admin_role_permissions rp join admin_roles r on r.id = rp.role_id group by 1 order by 1;
select code, description from admin_permissions where code = 'orders.delete';
```

Hasil yang diharapkan:
- Staff Kasir 14 izin, kecuali Anda pernah mengubahnya.
- `orders.delete` ada dengan keterangan "(sensitif)".

Lalu di aplikasi, masuk sebagai admin Staff Kasir dan buka halaman Pesanan. Tombol Batalkan harus ada, tombol Hapus tidak.
