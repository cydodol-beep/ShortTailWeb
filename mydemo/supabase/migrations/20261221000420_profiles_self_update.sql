-- =============================================================================
-- ShortTail.id — 20261221000420_profiles_self_update.sql
-- STATUS: DRAFT, disetujui pemilik (poin 3: customer boleh mengubah display_name dan avatar_url).
-- Grant dibatasi per kolom: profiles.role TIDAK bisa diubah oleh authenticated.
-- Policy profiles_update_self (migrasi 0100) tetap membatasi ke baris milik sendiri.
-- Idempotent.
-- =============================================================================

alter table public.profiles
  add column if not exists display_name text,
  add column if not exists avatar_url text;

grant update (display_name, avatar_url) on public.profiles to authenticated;
