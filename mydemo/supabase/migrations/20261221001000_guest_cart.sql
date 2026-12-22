-- =============================================================================
-- ShortTail.id — 20261221001000_guest_cart.sql
-- STATUS: DRAFT. Fase 9.1: keranjang tamu dan foto produk.
-- Sumber: blueprint V2_Updated bagian 3.11B dan 6.4.
-- Cara kerja keranjang tamu:
--  * Browser memegang token acak di cookie HttpOnly. Edge Function guest-cart mengubahnya
--    menjadi hash SHA-256. Database hanya mengenal hash itu.
--  * Semua fungsi guest_cart_* hanya bisa dipanggil service_role (Edge Function). anon dan
--    authenticated ditolak, jadi hash atau id keranjang yang bocor tidak cukup untuk membukanya.
--  * Harga, stok, dan status aktif selalu dibaca dari katalog saat keranjang ditampilkan.
--  * Keranjang tidak memesan stok. Stok baru dipotong saat checkout (Fase 9.2).
--  * Keranjang tamu berlaku 30 hari sejak kunjungan terakhir. Tujuh hari setelah itu datanya dihapus.
-- jsonb di sini hanya bentuk respons; tidak ada kolom JSON di tabel.
-- Idempotent.
-- =============================================================================

alter table public.shopping_carts add column if not exists order_notes text;
alter table public.shopping_carts drop constraint if exists shopping_carts_order_notes_length;
alter table public.shopping_carts add constraint shopping_carts_order_notes_length
  check (order_notes is null or char_length(order_notes) <= 500);

-- Harga saat pelanggan terakhir mengubah baris ini. Hanya untuk memberi tahu bahwa harga berubah,
-- tidak pernah dipakai menghitung total.
alter table public.shopping_cart_items add column if not exists unit_price_display_snapshot numeric(12,2);

create index if not exists idx_shopping_carts_visitor on public.shopping_carts(visitor_id);

-- ---------------------------------------------------------------------------
-- Inti keranjang, bekerja per cart_id. Tidak bisa dipanggil dari luar; Fase 9.2 memakainya
-- juga untuk keranjang pelanggan yang sudah login.
-- ---------------------------------------------------------------------------

-- Harga, stok, dan ketersediaan satu produk atau varian saat ini.
create or replace function public.cart_product_state(p_product_id uuid, p_variant_id uuid)
returns table (is_sellable boolean, unit_price numeric, stock integer)
language sql stable security definer set search_path = ''
as $$
  select
    p.is_active and case when p.has_variants then coalesce(v.is_active, false) else p_variant_id is null end,
    p.base_price + coalesce(v.price_adjustment, 0),
    case when p.has_variants then coalesce(v.stock_quantity, 0) else p.stock_quantity end
  from public.products p
  left join public.product_variants v on v.id = p_variant_id and v.product_id = p.id
  where p.id = p_product_id
$$;

create or replace function public.cart_view(p_cart_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with lines as (
    select i.id, i.product_id, i.variant_id, i.quantity, i.created_at,
      p.name, p.has_variants, v.variant_name,
      coalesce(v.sku, p.sku) as sku,
      coalesce(v.variant_image_url, p.main_image_url) as image_url,
      s.unit_price, i.unit_price_display_snapshot as old_price,
      case when s.is_sellable then s.stock else 0 end as stock,
      case
        when not s.is_sellable then 'unavailable'
        when s.stock = 0 then 'out_of_stock'
        when i.quantity > s.stock then 'insufficient'
        else 'ok'
      end as state
    from public.shopping_cart_items i
    join public.products p on p.id = i.product_id
    left join public.product_variants v on v.id = i.variant_id
    cross join lateral public.cart_product_state(i.product_id, i.variant_id) s
    where i.cart_id = p_cart_id
  )
  select jsonb_build_object(
    'notes', (select coalesce(c.order_notes, '') from public.shopping_carts c where c.id = p_cart_id),
    'items', coalesce(jsonb_agg(jsonb_build_object(
      'id', l.id, 'product_id', l.product_id, 'variant_id', l.variant_id,
      'name', l.name, 'variant_name', l.variant_name, 'has_variants', l.has_variants,
      'sku', l.sku, 'image_url', l.image_url, 'quantity', l.quantity,
      'unit_price', l.unit_price,
      'previous_price', case when l.old_price is distinct from l.unit_price then l.old_price end,
      'stock', l.stock, 'state', l.state
    ) order by l.created_at, l.id), '[]'::jsonb),
    'total_quantity', coalesce(sum(l.quantity), 0),
    -- Barang yang tidak bisa dibeli tidak ikut subtotal.
    'subtotal', coalesce(sum(l.unit_price * l.quantity) filter (where l.state in ('ok', 'insufficient')), 0)
  )
  from lines l
$$;

create or replace function public.cart_check_line(p_product_id uuid, p_variant_id uuid, p_quantity integer)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_state record;
begin
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Jumlah barang harus 1 sampai 999.' using errcode = 'CT422';
  end if;
  select * into v_state from public.cart_product_state(p_product_id, p_variant_id);
  if v_state is null then
    raise exception 'Produk tidak ditemukan.' using errcode = 'CT422';
  end if;
  if p_variant_id is null and (select p.has_variants from public.products p where p.id = p_product_id) then
    raise exception 'Pilih varian terlebih dahulu.' using errcode = 'CT422';
  end if;
  if not v_state.is_sellable then
    raise exception 'Produk atau varian ini sudah tidak dijual.' using errcode = 'CT422';
  end if;
  if v_state.stock = 0 then
    raise exception 'Stok barang ini habis.' using errcode = 'CT409';
  end if;
  if p_quantity > v_state.stock then
    raise exception 'Stok hanya tersisa %.', v_state.stock using errcode = 'CT409';
  end if;
  return v_state.unit_price;
end
$$;

create or replace function public.cart_add_item(p_cart_id uuid, p_product_id uuid, p_variant_id uuid, p_quantity integer)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_have integer;
  v_price numeric;
begin
  -- Kunci keranjang supaya dua tab yang menambah bersamaan tidak saling menimpa.
  perform 1 from public.shopping_carts c where c.id = p_cart_id and c.cart_status = 'active' for update;
  if not found then
    raise exception 'Keranjang tidak ditemukan.' using errcode = 'CT404';
  end if;
  select i.quantity into v_have from public.shopping_cart_items i
  where i.cart_id = p_cart_id and i.product_id = p_product_id and i.variant_id is not distinct from p_variant_id;
  if p_quantity is null or p_quantity < 1 or p_quantity > 999 then
    raise exception 'Jumlah barang harus 1 sampai 999.' using errcode = 'CT422';
  end if;
  if v_have is null and (select count(*) from public.shopping_cart_items i where i.cart_id = p_cart_id) >= 50 then
    raise exception 'Keranjang paling banyak berisi 50 jenis barang.' using errcode = 'CT422';
  end if;
  v_price := public.cart_check_line(p_product_id, p_variant_id, coalesce(v_have, 0) + p_quantity);
  insert into public.shopping_cart_items (cart_id, product_id, variant_id, quantity, unit_price_display_snapshot)
  values (p_cart_id, p_product_id, p_variant_id, p_quantity, v_price)
  on conflict (cart_id, product_id, variant_key) do update
    set quantity = public.shopping_cart_items.quantity + excluded.quantity,
        unit_price_display_snapshot = excluded.unit_price_display_snapshot,
        updated_at = now();
  update public.shopping_carts set updated_at = now() where id = p_cart_id;
end
$$;

-- Jumlah 0 menghapus baris. p_variant_id NULL berarti varian tidak diganti.
-- Ganti ke varian yang sudah ada di keranjang menggabungkan kedua baris.
create or replace function public.cart_update_item(p_cart_id uuid, p_item_id uuid, p_quantity integer, p_variant_id uuid default null)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item record;
  v_other record;
  v_price numeric;
begin
  perform 1 from public.shopping_carts c where c.id = p_cart_id and c.cart_status = 'active' for update;
  if not found then
    raise exception 'Keranjang tidak ditemukan.' using errcode = 'CT404';
  end if;
  select i.* into v_item from public.shopping_cart_items i where i.id = p_item_id and i.cart_id = p_cart_id;
  if not found then
    -- Sudah dihapus dari tab lain. Menghapus lagi tidak perlu dianggap gagal.
    if p_quantity = 0 then return; end if;
    raise exception 'Barang ini sudah tidak ada di keranjang.' using errcode = 'CT409';
  end if;

  if p_quantity = 0 then
    delete from public.shopping_cart_items where id = v_item.id;
  elsif p_variant_id is null or p_variant_id is not distinct from v_item.variant_id then
    v_price := public.cart_check_line(v_item.product_id, v_item.variant_id, p_quantity);
    update public.shopping_cart_items
    set quantity = p_quantity, unit_price_display_snapshot = v_price, updated_at = now()
    where id = v_item.id;
  else
    select i.* into v_other from public.shopping_cart_items i
    where i.cart_id = p_cart_id and i.product_id = v_item.product_id and i.variant_id = p_variant_id;
    if found then
      v_price := public.cart_check_line(v_item.product_id, p_variant_id, v_other.quantity + p_quantity);
      delete from public.shopping_cart_items where id = v_item.id;
      update public.shopping_cart_items
      set quantity = v_other.quantity + p_quantity, unit_price_display_snapshot = v_price, updated_at = now()
      where id = v_other.id;
    else
      v_price := public.cart_check_line(v_item.product_id, p_variant_id, p_quantity);
      update public.shopping_cart_items
      set variant_id = p_variant_id, quantity = p_quantity, unit_price_display_snapshot = v_price, updated_at = now()
      where id = v_item.id;
    end if;
  end if;
  update public.shopping_carts set updated_at = now() where id = p_cart_id;
end
$$;

create or replace function public.cart_set_notes(p_cart_id uuid, p_notes text)
returns void
language plpgsql security definer set search_path = ''
as $$
begin
  if char_length(coalesce(p_notes, '')) > 500 then
    raise exception 'Catatan paling panjang 500 huruf.' using errcode = 'CT422';
  end if;
  update public.shopping_carts
  set order_notes = nullif(btrim(p_notes), ''), updated_at = now()
  where id = p_cart_id and cart_status = 'active';
end
$$;

-- ---------------------------------------------------------------------------
-- Lapisan tamu: hash token -> keranjang.
-- ---------------------------------------------------------------------------

-- Visitor yang masih berlaku untuk hash ini, sekaligus memperpanjang masa berlakunya
-- (paling sering sekali sehari). NULL jika token salah, kedaluwarsa, atau sudah dipakai login.
create or replace function public.guest_visitor(p_token_hash text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_visitor record;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return null;
  end if;
  select s.id, s.last_seen_at into v_visitor from public.store_visitors s
  where s.visitor_token_hash = p_token_hash
    and s.expires_at > now()
    and s.conversion_status = 'visitor'
    and s.converted_auth_user_id is null
    and s.converted_customer_id is null;
  if not found then
    return null;
  end if;
  if v_visitor.last_seen_at < now() - interval '1 day' then
    update public.store_visitors set last_seen_at = now(), expires_at = now() + interval '30 days' where id = v_visitor.id;
    update public.shopping_carts set expires_at = now() + interval '30 days'
    where visitor_id = v_visitor.id and cart_status = 'active';
  end if;
  return v_visitor.id;
end
$$;

create or replace function public.guest_cart_id(p_token_hash text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid;
begin
  select c.id into v_cart from public.shopping_carts c
  where c.visitor_id = public.guest_visitor(p_token_hash)
    and c.cart_status = 'active' and c.auth_user_id is null and c.customer_id is null;
  if v_cart is null then
    raise exception 'Keranjang tidak ditemukan.' using errcode = 'CT404';
  end if;
  return v_cart;
end
$$;

-- Menghapus data tamu yang sudah lewat masa simpan. Dipanggil saat ada tamu baru, jadi tidak
-- butuh penjadwal. Dibatasi per panggilan supaya pelanggan tidak menunggu.
create or replace function public.cleanup_guest_carts(p_limit integer default 200)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_deleted integer;
begin
  update public.shopping_carts set cart_status = 'expired', updated_at = now()
  where id in (
    select c.id from public.shopping_carts c
    where c.cart_status = 'active' and c.expires_at < now() and c.auth_user_id is null and c.customer_id is null
    limit p_limit for update skip locked);
  delete from public.shopping_carts
  where id in (
    select c.id from public.shopping_carts c
    where c.cart_status = 'expired' and c.expires_at < now() - interval '7 days'
      and c.auth_user_id is null and c.customer_id is null
    limit p_limit for update skip locked);
  delete from public.store_visitors
  where id in (
    select s.id from public.store_visitors s
    where s.expires_at < now() - interval '7 days' and s.conversion_status = 'visitor'
      and not exists (select 1 from public.shopping_carts c where c.visitor_id = s.id)
    limit p_limit for update skip locked);
  get diagnostics v_deleted = row_count;
  return v_deleted;
end
$$;

create or replace function public.guest_cart_get(p_token_hash text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  return public.cart_view(public.guest_cart_id(p_token_hash));
end
$$;

-- Menambah barang. Jika token lama tidak berlaku, tamu baru dibuat dengan p_new_token_hash
-- (token barunya dibuat server). Respons 'issued' memberi tahu Edge Function cookie mana yang dipasang.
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

create or replace function public.guest_cart_update(
  p_token_hash text, p_item_id uuid, p_quantity integer, p_variant_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid := public.guest_cart_id(p_token_hash);
begin
  perform public.cart_update_item(v_cart, p_item_id, p_quantity, p_variant_id);
  return public.cart_view(v_cart);
end
$$;

create or replace function public.guest_cart_notes(p_token_hash text, p_notes text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid := public.guest_cart_id(p_token_hash);
begin
  perform public.cart_set_notes(v_cart, p_notes);
  return public.cart_view(v_cart);
end
$$;

-- ---------------------------------------------------------------------------
-- Hak panggil: hanya guest_cart_* untuk service_role. Fungsi inti tertutup untuk semua.
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('cart_product_state', 'cart_view', 'cart_check_line', 'cart_add_item', 'cart_update_item',
        'cart_set_notes', 'guest_visitor', 'guest_cart_id', 'cleanup_guest_carts', 'guest_cart_get',
        'guest_cart_add', 'guest_cart_update', 'guest_cart_notes')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.name in ('guest_cart_get', 'guest_cart_add', 'guest_cart_update', 'guest_cart_notes') then
      execute format('grant execute on function %s to service_role', f.sig);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Foto produk: admin produk boleh menaruh file asli di folder miliknya sendiri (media-incoming).
-- Yang menulis ke store-media tetap hanya Edge Function process-media.
-- ---------------------------------------------------------------------------
do $$
declare
  v_rule constant text := $r$bucket_id = 'media-incoming'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and (select public.has_admin_permission('products.update'))$r$;
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage.objects tidak ada; aturan foto produk dilewati';
    return;
  end if;
  execute 'drop policy if exists media_incoming_product_insert on storage.objects';
  execute 'create policy media_incoming_product_insert on storage.objects for insert to authenticated with check (' || v_rule || ')';
  execute 'drop policy if exists media_incoming_product_select on storage.objects';
  execute 'create policy media_incoming_product_select on storage.objects for select to authenticated using (' || v_rule || ')';
  execute 'drop policy if exists media_incoming_product_delete on storage.objects';
  execute 'create policy media_incoming_product_delete on storage.objects for delete to authenticated using (' || v_rule || ')';
end $$;
