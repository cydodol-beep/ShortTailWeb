-- =============================================================================
-- ShortTail.id — 20261221000430_profiles_revoke_updated_at.sql
-- STATUS: DRAFT. Memperbaiki kelebihan grant dari 20261221000100 (baris 60),
-- yang memberi authenticated UPDATE pada updated_at. Kontrak hanya mengizinkan
-- display_name dan avatar_url. Idempotent.
-- Catatan: updated_at nantinya diisi oleh trigger (dibuat terpisah bila diperlukan).
-- =============================================================================

revoke update (updated_at) on public.profiles from authenticated;
