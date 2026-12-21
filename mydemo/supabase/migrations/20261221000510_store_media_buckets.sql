-- =============================================================================
-- ShortTail.id — 20261221000510_store_media_buckets.sql
-- STATUS: DRAFT. Penyimpanan media toko (logo, ikon, gambar QRIS, animasi).
-- Alur:
--  1. Admin upload file asli (JPG/PNG/WebP/SVG/MP4) ke bucket privat media-incoming.
--  2. Edge Function process-media memeriksa izin, mendeteksi tipe dari isi file,
--     mengubah foto ke AVIF, membersihkan SVG, lalu menyimpan ke store-media.
--  3. Hanya service role (Edge Function) yang bisa menulis ke store-media.
-- Batas ukuran dan tipe juga ditegakkan oleh bucket (lapisan kedua setelah Edge Function).
-- Idempotent.
-- =============================================================================

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('media-incoming', 'media-incoming', false, 26214400,
   array['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml', 'video/mp4']),
  ('store-media', 'store-media', true, 26214400,
   array['image/webp', 'image/svg+xml', 'video/mp4'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

-- store-media: publik untuk dibaca, tidak ada tulis dari klien (hanya service role).
drop policy if exists store_media_public_read on storage.objects;
create policy store_media_public_read on storage.objects
  for select to anon, authenticated
  using (bucket_id = 'store-media');

-- media-incoming: hanya admin dengan store_settings.update yang bisa menaruh, melihat, dan menghapus file.
drop policy if exists media_incoming_admin_insert on storage.objects;
create policy media_incoming_admin_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'media-incoming' and (select public.has_admin_permission('store_settings.update')));

drop policy if exists media_incoming_admin_select on storage.objects;
create policy media_incoming_admin_select on storage.objects
  for select to authenticated
  using (bucket_id = 'media-incoming' and (select public.has_admin_permission('store_settings.update')));

drop policy if exists media_incoming_admin_delete on storage.objects;
create policy media_incoming_admin_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'media-incoming' and (select public.has_admin_permission('store_settings.update')));
