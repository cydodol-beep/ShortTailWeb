-- =============================================================================
-- ShortTail.id — 20261221001600_security_hardening.sql
-- STATUS: DRAFT. Fase 12: perbaikan temuan audit keamanan (docs/phase12-security-audit.md).
--  T1  Bucket store-media tidak bisa lagi didaftar isinya. Link foto publik tetap jalan.
--  T2  Batas laju keranjang tamu: per pengunjung (lewat Edge Function) dan total per 10 menit.
--  T3  Audit log untuk perubahan pelanggan, pengiriman, produk, dan kategori oleh admin.
--  T4  Batas diskon dan updated_by di pengaturan toko tidak terbaca publik.
-- Tidak ada kolom JSON. jsonb di fungsi hanya dipakai untuk membandingkan baris.
-- Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- T1. Bucket publik tidak butuh kebijakan SELECT untuk dibaca lewat link publik.
-- Kebijakan itu justru membuka daftar semua file (termasuk foto anabul) ke siapa saja.
-- ---------------------------------------------------------------------------
do $$
begin
  if to_regclass('storage.objects') is not null then
    execute 'drop policy if exists store_media_public_read on storage.objects';
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- T2. Batas laju keranjang tamu.
-- ---------------------------------------------------------------------------
create table if not exists public.guest_rate_limits (
  key_hash text primary key check (key_hash ~ '^[0-9a-f]{64}$'),
  window_start timestamptz not null default now(),
  hits integer not null default 0 check (hits >= 0)
);
alter table public.guest_rate_limits enable row level security;
revoke all on public.guest_rate_limits from anon, authenticated;

-- Menambah hitungan untuk satu kunci (hash IP dari Edge Function). true = masih boleh.
create or replace function public.guest_rate_hit(p_key_hash text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_hits integer;
begin
  if p_key_hash is null or p_key_hash !~ '^[0-9a-f]{64}$' or p_limit < 1 or p_window_seconds < 1 then
    raise exception 'argumen batas laju tidak valid' using errcode = '22023';
  end if;
  -- Bersihkan sedikit demi sedikit supaya tabel tidak tumbuh terus.
  delete from public.guest_rate_limits
  where key_hash in (select key_hash from public.guest_rate_limits where window_start < now() - interval '1 day' limit 100);
  insert into public.guest_rate_limits as g (key_hash, window_start, hits) values (p_key_hash, now(), 1)
  on conflict (key_hash) do update
    set hits = case when g.window_start < now() - make_interval(secs => p_window_seconds) then 1 else g.hits + 1 end,
        window_start = case when g.window_start < now() - make_interval(secs => p_window_seconds) then now() else g.window_start end
  returning hits into v_hits;
  return v_hits <= p_limit;
end
$$;
revoke all on function public.guest_rate_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.guest_rate_hit(text, integer, integer) to service_role;

create index if not exists idx_store_visitors_created on public.store_visitors(created_at);

-- Sama dengan versi 1000, ditambah batas total tamu baru per 10 menit. Ini jaring pengaman bila
-- Edge Function dipanggil langsung tanpa melewati batas per pengunjung.
create or replace function public.guest_cart_add(
  p_token_hash text, p_new_token_hash text, p_product_id uuid, p_variant_id uuid, p_quantity integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_visitor uuid := public.guest_visitor(p_token_hash);
  v_cart uuid;
  v_issued boolean := false;
begin
  if v_visitor is null then
    if p_new_token_hash is null or p_new_token_hash !~ '^[0-9a-f]{64}$' then
      raise exception 'token hash tidak valid' using errcode = '22023';
    end if;
    if (select count(*) from public.store_visitors s where s.created_at > now() - interval '10 minutes') >= 300 then
      raise exception 'Toko sedang ramai. Coba tambahkan ke keranjang lagi sebentar lagi.' using errcode = 'CT429';
    end if;
    perform public.cleanup_guest_carts();
    insert into public.store_visitors (visitor_token_hash, expires_at)
    values (p_new_token_hash, now() + interval '30 days') returning id into v_visitor;
    v_issued := true;
  end if;
  insert into public.shopping_carts (visitor_id, expires_at)
  values (v_visitor, now() + interval '30 days')
  on conflict (visitor_id) where cart_status = 'active' and visitor_id is not null do nothing;
  select c.id into strict v_cart from public.shopping_carts c
  where c.visitor_id = v_visitor and c.cart_status = 'active';
  perform public.cart_add_item(v_cart, p_product_id, p_variant_id, p_quantity);
  return jsonb_build_object('issued', v_issued, 'cart', public.cart_view(v_cart));
end
$$;
revoke all on function public.guest_cart_add(text, text, uuid, uuid, integer) from public, anon, authenticated;
grant execute on function public.guest_cart_add(text, text, uuid, uuid, integer) to service_role;

-- ---------------------------------------------------------------------------
-- T3. Audit perubahan oleh admin. Hanya dicatat bila pelakunya admin aktif, jadi pelanggan yang
-- mengubah profilnya sendiri tidak masuk audit admin.
-- Argumen trigger: 1 awalan aksi, 2 jenis entitas, 3 kolom yang diabaikan saat update (dipisah koma),
-- 4 'skip_delete' bila penghapusan sudah dicatat oleh RPC-nya sendiri.
-- ---------------------------------------------------------------------------
create or replace function public.audit_admin_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_ignore text[] := string_to_array(coalesce(nullif(tg_argv[2], ''), 'updated_at'), ',');
  v_old jsonb;
  v_new jsonb;
  v_changed text;
  v_id uuid;
begin
  if not public.is_active_admin() then
    return null;
  end if;
  if tg_op = 'DELETE' and coalesce(tg_argv[3], '') = 'skip_delete' then
    return null;
  end if;
  if tg_op = 'UPDATE' then
    v_old := to_jsonb(old) - v_ignore;
    v_new := to_jsonb(new) - v_ignore;
    if v_old = v_new then
      return null;
    end if;
    select string_agg(k, ', ' order by k) into v_changed
    from jsonb_object_keys(v_new) k where v_new -> k is distinct from v_old -> k;
  end if;
  v_id := case when tg_op = 'DELETE' then old.id else new.id end;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values ((select auth.uid()),
          tg_argv[0] || case tg_op when 'INSERT' then '.created' when 'UPDATE' then '.updated' else '.deleted' end,
          tg_argv[1], v_id,
          case when tg_op = 'UPDATE' then 'kolom: ' || v_changed end);
  return null;
end
$$;
revoke all on function public.audit_admin_change() from public, anon, authenticated;

drop trigger if exists trg_customers_admin_audit on public.customers;
create trigger trg_customers_admin_audit after insert or update or delete on public.customers
  for each row execute function public.audit_admin_change('customer', 'customer', 'updated_at,phone_normalized');

drop trigger if exists trg_shipping_methods_admin_audit on public.shipping_methods;
create trigger trg_shipping_methods_admin_audit after insert or update or delete on public.shipping_methods
  for each row execute function public.audit_admin_change('shipping_method', 'shipping_method', 'updated_at');

drop trigger if exists trg_shipping_rates_admin_audit on public.shipping_method_rates;
create trigger trg_shipping_rates_admin_audit after insert or update or delete on public.shipping_method_rates
  for each row execute function public.audit_admin_change('shipping_rate', 'shipping_rate', 'updated_at');

-- Harga dan hapus produk/kategori sudah dicatat RPC-nya; stok dicatat lewat penyesuaian stok dan pesanan.
drop trigger if exists trg_products_admin_audit on public.products;
create trigger trg_products_admin_audit after insert or update or delete on public.products
  for each row execute function public.audit_admin_change('product', 'product', 'updated_at,stock_quantity,base_price', 'skip_delete');

drop trigger if exists trg_categories_admin_audit on public.categories;
create trigger trg_categories_admin_audit after insert or update or delete on public.categories
  for each row execute function public.audit_admin_change('category', 'category', 'updated_at', 'skip_delete');

-- ---------------------------------------------------------------------------
-- T4. Kolom internal pengaturan toko. Tamu dan pelanggan membaca kolom publik saja; admin membaca
-- semuanya lewat admin_store_settings(). Hak UPDATE untuk admin tidak berubah.
-- ---------------------------------------------------------------------------
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into v_cols
  from information_schema.columns
  where table_schema = 'public' and table_name = 'store_settings'
    and column_name not in ('discount_approval_percent', 'updated_by');
  execute 'revoke select on public.store_settings from anon, authenticated';
  execute format('grant select (%s) on public.store_settings to anon, authenticated', v_cols);
end
$$;

-- Mengembalikan satu baris (bukan setof), jadi API selalu menjawab berupa objek.
drop function if exists public.admin_store_settings();
create function public.admin_store_settings()
returns public.store_settings
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.store_settings;
begin
  -- Dipakai halaman Pengaturan toko, Kasir (batas diskon), dan cetak dokumen pesanan.
  if not (public.has_admin_permission('store_settings.view') or public.has_admin_permission('pos.access')
          or public.has_admin_permission('orders.view')) then
    raise exception 'tidak punya izin membaca pengaturan toko' using errcode = '42501';
  end if;
  select * into v from public.store_settings s where s.id = 1;
  return v;
end
$$;
revoke all on function public.admin_store_settings() from public, anon;
grant execute on function public.admin_store_settings() to authenticated;
