# Fase 3 — Autentikasi dan RBAC Admin (rencana singkat)

**Status:** IN PROGRESS. Bagian database sudah didraf dan diuji lokal. Bagian UI dan auth nyata menunggu project Supabase dev.

## Sudah selesai (database, DRAFT)

- `supabase/migrations/20261221000400_admin_rbac_rpcs.sql`
  - `admin_my_permissions()`: permission efektif untuk navigasi.
  - `admin_assign_role(target, role_code)`: hanya `supervisor_admin` atau `staff_admin`. Menolak mengubah diri sendiri, menurunkan Master terakhir, dan menetapkan `master_admin`.
  - `admin_set_active(target, is_active)`: menolak menonaktifkan diri sendiri dan Master Admin aktif terakhir.
  - `admin_set_role_permission(role, permission, grant)`: role master dilindungi sistem. Setiap perubahan tercatat di change log dan audit log.
- Uji: `scripts/db/rbac-rpc-test.mjs`, lulus semua (lebih dari 25 pemeriksaan).

## Belum selesai (butuh Supabase dev)

1. Login email/password dan Google OAuth, sesi, pemulihan password, sign-out.
2. Undangan admin lewat Edge Function server-side (`auth.admin.inviteUserByEmail`). Tidak boleh dari browser.
3. Provisioning owner pertama: prosedur satu kali di server, bukan endpoint publik.
4. Guard rute admin dan navigasi berbasis permission di klien. Keamanan tetap di RLS dan RPC.
5. Admin Management UI: daftar admin, undang, ubah role, matriks permission, nonaktifkan, dan audit log.
6. Migrasi data role legacy sesuai keputusan: `owner` → `master_admin`, `cashier` → `staff_admin`. `admin` diputuskan per akun.
7. Uji end-to-end: customer tidak bisa jadi admin, API langsung ditolak, admin nonaktif kehilangan akses.

## Keputusan yang perlu Anda

- Apakah undangan admin dikirim lewat email Supabase (default) atau provider lain?
- Siapa yang menjadi owner pertama, dan bagaimana prosedur bootstrap-nya?
