-- =============================================================================
-- ShortTail.id — 20261221000450_catalog_inventory_customers.sql
-- STATUS: DRAFT. Fase 4: katalog, inventaris, pelanggan.
-- Prinsip:
--  * Stok dan harga TIDAK bisa diubah lewat UPDATE tabel langsung (grant per kolom dicabut).
--    Perubahan lewat RPC yang memeriksa permission dan menulis audit.
--  * Stok produk dengan varian = jumlah stok varian (satu sumber kebenaran, tidak dipotong dua kali).
--  * Telepon dinormalisasi otomatis ke format 628… oleh trigger.
--  * Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Audit: tambah kolom entity agar perubahan katalog bisa dilacak ke baris asalnya
-- ---------------------------------------------------------------------------
alter table public.admin_audit_logs add column if not exists entity_id uuid;
alter table public.admin_audit_logs add column if not exists details text;

-- ---------------------------------------------------------------------------
-- updated_at otomatis
-- ---------------------------------------------------------------------------
create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_categories_touch on public.categories;
create trigger trg_categories_touch before update on public.categories
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_products_touch on public.products;
create trigger trg_products_touch before update on public.products
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_product_variants_touch on public.product_variants;
create trigger trg_product_variants_touch before update on public.product_variants
  for each row execute function public.touch_updated_at();

drop trigger if exists trg_customers_touch on public.customers;
create trigger trg_customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Normalisasi telepon Indonesia ke format kanonik 628…
-- Menerima: 08…, 8…, 628…, +628…, dengan spasi atau tanda hubung.
-- Mengembalikan NULL jika tidak bisa dinormalisasi.
-- ---------------------------------------------------------------------------
create or replace function public.normalize_phone_id(p_raw text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text;
begin
  if p_raw is null then
    return null;
  end if;
  d := regexp_replace(p_raw, '\D', '', 'g');
  if d = '' then
    return null;
  end if;
  if left(d, 2) = '62' then
    null; -- sudah format internasional, pakai apa adanya
  elsif left(d, 1) = '0' then
    d := '62' || substr(d, 2);
  elsif left(d, 1) = '8' then
    d := '62' || d;
  else
    return null;
  end if;
  if d !~ '^628[0-9]{8,11}$' then
    return null;
  end if;
  return d;
end;
$$;

create or replace function public.customers_set_phone_normalized()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.phone is null or btrim(new.phone) = '' then
    new.phone_normalized := null;
    return new;
  end if;
  new.phone_normalized := public.normalize_phone_id(new.phone);
  if new.phone_normalized is null then
    raise exception 'nomor telepon tidak valid' using errcode = '22023';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_customers_phone on public.customers;
create trigger trg_customers_phone before insert or update of phone on public.customers
  for each row execute function public.customers_set_phone_normalized();

-- Peninjauan duplikat telepon. Tidak ada merge otomatis.
create or replace function public.customers_phone_duplicates()
returns table (
  phone_normalized text,
  customer_count bigint,
  customer_ids uuid[]
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_admin_permission('customers.view') then
    raise exception 'forbidden: customers.view' using errcode = '42501';
  end if;
  return query
    select c.phone_normalized, count(*), array_agg(c.id)
    from public.customers c
    where c.phone_normalized is not null
    group by c.phone_normalized
    having count(*) > 1
    order by count(*) desc, c.phone_normalized;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grant per kolom: hanya kolom non-sensitif yang bisa diubah langsung.
-- ---------------------------------------------------------------------------
revoke insert, update on public.products from authenticated;
grant insert (name, description, sku, category, category_id, base_price, condition, has_variants,
              unit_weight_grams, is_active, status, main_image_url) on public.products to authenticated;
grant update (name, description, sku, category, category_id, condition, has_variants,
              unit_weight_grams, is_active, status, main_image_url) on public.products to authenticated;

revoke insert, update on public.product_variants from authenticated;
grant insert (product_id, variant_name, sku, variant_image_url, unit_label, weight_grams, is_active)
  on public.product_variants to authenticated;
grant update (variant_name, sku, variant_image_url, unit_label, weight_grams, is_active)
  on public.product_variants to authenticated;

-- Hapus hanya lewat RPC yang memeriksa keterkaitan.
revoke delete on public.categories from authenticated;
revoke delete on public.products from authenticated;
revoke delete on public.product_variants from authenticated;

-- ---------------------------------------------------------------------------
-- RPC: ubah harga dasar produk (products.update_price)
-- ---------------------------------------------------------------------------
create or replace function public.set_product_base_price(p_product_id uuid, p_price numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_old numeric;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('products.update_price') then
    raise exception 'forbidden: products.update_price' using errcode = '42501';
  end if;
  if p_price is null or p_price < 0 then
    raise exception 'harga tidak valid' using errcode = '22023';
  end if;

  select base_price into v_old from public.products where id = p_product_id for update;
  if not found then
    raise exception 'produk tidak ditemukan' using errcode = '22023';
  end if;

  update public.products set base_price = p_price where id = p_product_id;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'product.price_changed', 'product', p_product_id,
          format('harga %s -> %s', v_old, p_price));
end;
$$;

-- RPC: ubah selisih harga varian (products.update_price)
create or replace function public.set_variant_price_adjustment(p_variant_id uuid, p_adjustment numeric)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_old numeric;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('products.update_price') then
    raise exception 'forbidden: products.update_price' using errcode = '42501';
  end if;

  select price_adjustment into v_old from public.product_variants where id = p_variant_id for update;
  if not found then
    raise exception 'varian tidak ditemukan' using errcode = '22023';
  end if;

  update public.product_variants set price_adjustment = p_adjustment where id = p_variant_id;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'product_variant.price_changed', 'product_variant', p_variant_id,
          format('selisih %s -> %s', v_old, p_adjustment));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: penyesuaian stok (inventory.adjust_stock). Satu sumber kebenaran:
--  * produk tanpa varian: stok ada di products.stock_quantity
--  * produk dengan varian: stok ada di varian; products.stock_quantity = jumlah stok varian
-- ---------------------------------------------------------------------------
create or replace function public.adjust_stock(
  p_product_id uuid,
  p_variant_id uuid,
  p_delta integer,
  p_reason text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_has_variants boolean;
  v_old integer;
  v_new integer;
  v_target uuid;
  v_entity text;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('inventory.adjust_stock') then
    raise exception 'forbidden: inventory.adjust_stock' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'perubahan stok tidak boleh nol' using errcode = '22023';
  end if;
  if p_reason is null or length(btrim(p_reason)) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;

  select has_variants into v_has_variants from public.products where id = p_product_id for update;
  if not found then
    raise exception 'produk tidak ditemukan' using errcode = '22023';
  end if;

  if p_variant_id is not null then
    select stock_quantity into v_old
    from public.product_variants
    where id = p_variant_id and product_id = p_product_id
    for update;
    if not found then
      raise exception 'varian tidak ditemukan pada produk ini' using errcode = '22023';
    end if;
    v_new := v_old + p_delta;
    if v_new < 0 then
      raise exception 'stok tidak boleh negatif' using errcode = '23514';
    end if;
    update public.product_variants set stock_quantity = v_new where id = p_variant_id;
    update public.products
       set stock_quantity = (select coalesce(sum(stock_quantity), 0) from public.product_variants where product_id = p_product_id)
     where id = p_product_id;
    v_target := p_variant_id;
    v_entity := 'product_variant';
  else
    if v_has_variants then
      raise exception 'produk ini memakai varian: sesuaikan stok per varian' using errcode = '22023';
    end if;
    select stock_quantity into v_old from public.products where id = p_product_id;
    v_new := v_old + p_delta;
    if v_new < 0 then
      raise exception 'stok tidak boleh negatif' using errcode = '23514';
    end if;
    update public.products set stock_quantity = v_new where id = p_product_id;
    v_target := p_product_id;
    v_entity := 'product';
  end if;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'inventory.adjusted', v_entity, v_target,
          format('delta %s, stok %s -> %s, alasan: %s', p_delta, v_old, v_new, btrim(p_reason)));

  return v_new;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: hapus kategori aman (categories.manage). Menolak jika masih dipakai produk.
-- ---------------------------------------------------------------------------
create or replace function public.delete_category_safe(p_category_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_in_use bigint;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('categories.manage') then
    raise exception 'forbidden: categories.manage' using errcode = '42501';
  end if;

  select count(*) into v_in_use from public.products where category_id = p_category_id;
  if v_in_use > 0 then
    raise exception 'kategori masih dipakai % produk; pindahkan produknya dulu atau nonaktifkan kategori', v_in_use
      using errcode = '23503';
  end if;

  delete from public.categories where id = p_category_id;
  if not found then
    raise exception 'kategori tidak ditemukan' using errcode = '22023';
  end if;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'category.deleted', 'category', p_category_id, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: hapus produk aman (products.delete). Menolak jika produk ada di keranjang.
-- ---------------------------------------------------------------------------
create or replace function public.delete_product_safe(p_product_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_in_cart bigint;
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission('products.delete') then
    raise exception 'forbidden: products.delete' using errcode = '42501';
  end if;

  select count(*) into v_in_cart from public.shopping_cart_items where product_id = p_product_id;
  if v_in_cart > 0 then
    raise exception 'produk ada di keranjang pelanggan; nonaktifkan saja' using errcode = '23503';
  end if;

  delete from public.products where id = p_product_id;
  if not found then
    raise exception 'produk tidak ditemukan' using errcode = '22023';
  end if;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'product.deleted', 'product', p_product_id, null);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: daftar stok rendah (inventory.view)
-- ---------------------------------------------------------------------------
create or replace function public.low_stock_items(p_threshold integer default 5)
returns table (
  item_kind text,
  product_id uuid,
  variant_id uuid,
  item_name text,
  item_sku text,
  item_stock integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_admin_permission('inventory.view') then
    raise exception 'forbidden: inventory.view' using errcode = '42501';
  end if;
  return query
    select s.item_kind, s.product_id, s.variant_id, s.item_name, s.item_sku, s.item_stock
    from (
      select 'product'::text as item_kind, p.id as product_id, null::uuid as variant_id,
             p.name::text as item_name, p.sku::text as item_sku, p.stock_quantity as item_stock
      from public.products p
      where p.is_active and not p.has_variants and p.stock_quantity <= p_threshold
      union all
      select 'variant'::text, p.id, v.id,
             (p.name || ' — ' || v.variant_name)::text, v.sku::text, v.stock_quantity
      from public.product_variants v
      join public.products p on p.id = v.product_id
      where p.is_active and v.is_active and v.stock_quantity <= p_threshold
    ) s
    order by s.item_stock, s.item_name;
end;
$$;

-- ---------------------------------------------------------------------------
-- Hak eksekusi RPC: hanya authenticated. Anon dan PUBLIC ditutup.
-- ---------------------------------------------------------------------------
revoke all on function public.normalize_phone_id(text) from public, anon;
grant execute on function public.normalize_phone_id(text) to authenticated;

revoke all on function public.customers_phone_duplicates() from public, anon;
grant execute on function public.customers_phone_duplicates() to authenticated;

revoke all on function public.set_product_base_price(uuid, numeric) from public, anon;
grant execute on function public.set_product_base_price(uuid, numeric) to authenticated;

revoke all on function public.set_variant_price_adjustment(uuid, numeric) from public, anon;
grant execute on function public.set_variant_price_adjustment(uuid, numeric) to authenticated;

revoke all on function public.adjust_stock(uuid, uuid, integer, text) from public, anon;
grant execute on function public.adjust_stock(uuid, uuid, integer, text) to authenticated;

revoke all on function public.delete_category_safe(uuid) from public, anon;
grant execute on function public.delete_category_safe(uuid) to authenticated;

revoke all on function public.delete_product_safe(uuid) from public, anon;
grant execute on function public.delete_product_safe(uuid) to authenticated;

revoke all on function public.low_stock_items(integer) from public, anon;
grant execute on function public.low_stock_items(integer) to authenticated;

revoke all on function public.touch_updated_at() from public, anon, authenticated;
revoke all on function public.customers_set_phone_normalized() from public, anon, authenticated;
