-- =============================================================================
-- ShortTail.id — 20261221000410_hardening_grants.sql
-- STATUS: DRAFT, disetujui pemilik untuk poin 1 (audit ACL, 2026-12-21).
-- Tujuan: handle_new_auth_user adalah trigger, tidak boleh bisa dipanggil lewat API.
-- Trigger on_auth_user_created tetap berjalan karena tidak memerlukan EXECUTE dari role pemanggil.
-- Idempotent: revoke ulang tidak menimbulkan error.
-- =============================================================================

revoke all on function public.handle_new_auth_user() from public, anon, authenticated;
