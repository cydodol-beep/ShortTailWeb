-- =============================================================================
-- ShortTail.id — 20261221001100_customer_checkout.sql
-- STATUS: DRAFT. Fase 9.2: akun pelanggan, klaim keranjang tamu, dan checkout WebStore.
-- Sumber: blueprint V2_Updated 3.10, 3.11B, 6.2, 6.4.
-- Prinsip:
--  * Pelanggan hanya bisa menyentuh datanya sendiri; semua fungsi memakai auth.uid().
--  * Nomor WhatsApp bukan bukti kepemilikan. Nomor yang sudah ada di data lama tidak pernah
--    disambungkan otomatis; admin melihatnya di daftar duplikat pelanggan.
--  * Klaim keranjang tamu butuh dua bukti: token tamu (cookie) dan login. Keduanya diperiksa
--    Edge Function guest-cart, jadi guest_cart_claim hanya untuk service_role.
--  * Total dihitung satu fungsi (web_checkout_totals) untuk pratinjau dan untuk pesanan.
--  * Pesanan, stok, dan status keranjang berubah dalam satu transaksi. Gagal = keranjang utuh.
--  * Urutan kunci: keranjang -> produk (urut id) -> penomoran, sama dengan POS.
-- jsonb di sini hanya bentuk respons; tidak ada kolom JSON di tabel.
-- Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Profil pelanggan
-- ---------------------------------------------------------------------------

-- Baris pelanggan milik akun ini, hanya jika datanya cukup untuk mengirim barang.
create or replace function public.my_complete_customer()
returns uuid
language sql stable security definer set search_path = ''
as $$
  select c.id from public.customers c
  where c.auth_user_id = (select auth.uid())
    and btrim(c.name) <> '' and c.phone_normalized is not null
    and nullif(btrim(c.address), '') is not null
    and nullif(btrim(c.province), '') is not null
    and nullif(btrim(c.city), '') is not null
$$;

create or replace function public.save_my_profile(
  p_name text, p_phone text, p_address text, p_province text, p_city text, p_postcode text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_phone text := public.normalize_phone_id(p_phone);
  v_id uuid;
begin
  if v_uid is null then
    raise exception 'Silakan masuk dulu.' using errcode = 'CT401';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 120 then
    raise exception 'Nama lengkap harus 2 sampai 120 huruf.' using errcode = 'CT422';
  end if;
  if v_phone is null then
    raise exception 'Nomor WhatsApp tidak valid. Contoh: 0812-3456-7890.' using errcode = 'CT422';
  end if;
  if char_length(btrim(coalesce(p_address, ''))) not between 8 and 500 then
    raise exception 'Alamat lengkap harus 8 sampai 500 huruf.' using errcode = 'CT422';
  end if;
  if char_length(btrim(coalesce(p_province, ''))) not between 2 and 100
     or char_length(btrim(coalesce(p_city, ''))) not between 2 and 100 then
    raise exception 'Provinsi dan kota wajib diisi.' using errcode = 'CT422';
  end if;
  if nullif(btrim(p_postcode), '') is not null and btrim(p_postcode) !~ '^[0-9]{5}$' then
    raise exception 'Kode pos harus 5 angka.' using errcode = 'CT422';
  end if;

  insert into public.customers as c (auth_user_id, name, phone, address, province, city, postcode)
  values (v_uid, btrim(p_name), v_phone, btrim(p_address), btrim(p_province), btrim(p_city), nullif(btrim(p_postcode), ''))
  on conflict (auth_user_id) do update set
    name = excluded.name,
    -- Nomor baru belum pernah diperiksa admin.
    phone_verification_status = case when c.phone_normalized is distinct from excluded.phone then 'unverified' else c.phone_verification_status end,
    phone_verified_at = case when c.phone_normalized is distinct from excluded.phone then null else c.phone_verified_at end,
    phone = excluded.phone,
    address = excluded.address,
    province = excluded.province,
    city = excluded.city,
    postcode = excluded.postcode
  returning c.id into v_id;

  update public.shopping_carts set customer_id = v_id
  where auth_user_id = v_uid and cart_status = 'active' and customer_id is distinct from v_id;
  update public.store_visitors set conversion_status = 'customer', converted_customer_id = v_id
  where converted_auth_user_id = v_uid and conversion_status <> 'customer';
  return v_id;
end
$$;

-- ---------------------------------------------------------------------------
-- Keranjang akun
-- ---------------------------------------------------------------------------
create or replace function public.my_cart_id(p_create boolean default false)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_cart uuid;
begin
  if v_uid is null then
    raise exception 'Silakan masuk dulu.' using errcode = 'CT401';
  end if;
  if p_create then
    insert into public.shopping_carts (auth_user_id, customer_id)
    values (v_uid, (select c.id from public.customers c where c.auth_user_id = v_uid))
    on conflict do nothing;
  end if;
  select c.id into v_cart from public.shopping_carts c where c.auth_user_id = v_uid and c.cart_status = 'active';
  return v_cart;
end
$$;

create or replace function public.my_cart_get()
returns jsonb
language plpgsql security definer set search_path = ''
as $$
begin
  -- Tanpa keranjang, cart_view mengembalikan daftar kosong.
  return public.cart_view(public.my_cart_id()) || jsonb_build_object(
    'notes', coalesce((select c.order_notes from public.shopping_carts c where c.id = public.my_cart_id()), ''));
end
$$;

create or replace function public.my_cart_add(p_product_id uuid, p_variant_id uuid, p_quantity integer)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid := public.my_cart_id(true);
begin
  perform public.cart_add_item(v_cart, p_product_id, p_variant_id, p_quantity);
  return public.cart_view(v_cart);
end
$$;

create or replace function public.my_cart_update(p_item_id uuid, p_quantity integer, p_variant_id uuid default null)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid := public.my_cart_id();
begin
  if v_cart is null then
    raise exception 'Barang ini sudah tidak ada di keranjang.' using errcode = 'CT409';
  end if;
  perform public.cart_update_item(v_cart, p_item_id, p_quantity, p_variant_id);
  return public.cart_view(v_cart);
end
$$;

create or replace function public.my_cart_notes(p_notes text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_cart uuid := public.my_cart_id();
begin
  -- Simpan catatan yang terlambat tidak boleh membuat keranjang baru setelah pesanan jadi.
  if v_cart is null then
    raise exception 'Keranjang kosong.' using errcode = 'CT409';
  end if;
  perform public.cart_set_notes(v_cart, p_notes);
  return public.cart_view(v_cart);
end
$$;

-- Pindahkan keranjang tamu ke akun. Barang yang sama dijumlahkan; kelebihan stok tidak dipotong,
-- melainkan ditandai supaya pelanggan meninjau sendiri. Token tamu hanya berlaku sekali.
create or replace function public.guest_cart_claim(p_token_hash text, p_auth_user_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_visitor uuid := public.guest_visitor(p_token_hash);
  v_customer uuid;
  v_guest record;
  v_mine uuid;
  v_merged boolean := false;
begin
  if p_auth_user_id is null or not exists (select 1 from auth.users u where u.id = p_auth_user_id) then
    raise exception 'akun tidak ditemukan' using errcode = '22023';
  end if;
  -- Dua tab yang mengklaim bersamaan: yang kedua menunggu, lalu melihat token sudah terpakai.
  perform 1 from public.store_visitors s
  where s.id = v_visitor and s.conversion_status = 'visitor' for update;
  if v_visitor is null or not found then
    return jsonb_build_object('claimed', false, 'merged', false);
  end if;

  select c.id into v_customer from public.customers c where c.auth_user_id = p_auth_user_id;
  select c.id, c.order_notes into v_guest from public.shopping_carts c
  where c.visitor_id = v_visitor and c.cart_status = 'active' for update;

  if v_guest.id is not null then
    select c.id into v_mine from public.shopping_carts c
    where c.auth_user_id = p_auth_user_id and c.cart_status = 'active' for update;
    if v_mine is null then
      begin
        update public.shopping_carts
        set auth_user_id = p_auth_user_id, customer_id = v_customer, expires_at = null, updated_at = now()
        where id = v_guest.id;
      exception when unique_violation then
        -- Keranjang akun baru saja dibuat dari tempat lain.
        select c.id into v_mine from public.shopping_carts c
        where c.auth_user_id = p_auth_user_id and c.cart_status = 'active' for update;
      end;
    end if;
    if v_mine is not null then
      insert into public.shopping_cart_items as i (cart_id, product_id, variant_id, quantity, unit_price_display_snapshot)
      select v_mine, g.product_id, g.variant_id, g.quantity, g.unit_price_display_snapshot
      from public.shopping_cart_items g where g.cart_id = v_guest.id
      on conflict (cart_id, product_id, variant_key) do update
        set quantity = least(i.quantity + excluded.quantity, 999), updated_at = now();
      v_merged := found;
      update public.shopping_carts c
      set order_notes = case
            when v_guest.order_notes is null or c.order_notes = v_guest.order_notes then c.order_notes
            else left(concat_ws(E'\n', c.order_notes, v_guest.order_notes), 500) end,
          updated_at = now()
      where c.id = v_mine;
      delete from public.shopping_carts where id = v_guest.id;
    end if;
  end if;

  update public.store_visitors
  set converted_auth_user_id = p_auth_user_id,
      converted_customer_id = v_customer,
      conversion_status = case when v_customer is null then 'authenticated_profile_incomplete' else 'customer' end
  where id = v_visitor;
  return jsonb_build_object('claimed', true, 'merged', v_merged);
end
$$;

-- ---------------------------------------------------------------------------
-- Checkout
-- ---------------------------------------------------------------------------

-- Kurir aktif beserta tujuan yang punya tarif.
create or replace function public.web_shipping_options()
returns table (method_id uuid, method_name text, province_code text, province_name text, city_code text, city_name text)
language sql stable security definer set search_path = ''
as $$
  select distinct m.id, m.name, r.province_code, r.province_name, r.city_code, r.city_name
  from public.shipping_methods m
  join public.shipping_method_rates r on r.shipping_method_id = m.id and r.is_active
  where m.is_active and (select auth.uid()) is not null
  order by 2, 4, 6 nulls first
$$;

create or replace function public.web_payment_allowed(p_payment_method text, p_shipping_mode text, p_total numeric)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select case p_payment_method
      when 'bank_transfer' then s.bank_transfer_enabled and nullif(btrim(s.bank_account_number), '') is not null
      when 'qris' then public.is_qris_eligible(p_total) and nullif(btrim(s.qris_image_url), '') is not null
      when 'cod' then s.enable_cod and p_shipping_mode = 'quote'
      else false end
    from public.store_settings s where s.id = 1), false)
$$;

-- Satu-satunya perhitungan total WebStore. PPN hanya atas barang, sama dengan POS.
create or replace function public.web_checkout_totals(
  p_cart_id uuid, p_shipping_mode text, p_shipping_method_id uuid, p_province_code text, p_city_code text, p_payment_method text)
returns table (subtotal numeric, weight integer, tax_rate numeric, tax numeric, shipping_fee numeric,
  etd_min integer, etd_max integer, cod_fee numeric, total numeric)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_settings public.store_settings%rowtype;
  v_weight bigint;
begin
  select * into v_settings from public.store_settings s where s.id = 1;
  select coalesce(sum(st.unit_price * i.quantity), 0),
         coalesce(sum(coalesce(v.weight_grams, p.unit_weight_grams, 0)::bigint * i.quantity), 0)
    into subtotal, v_weight
  from public.shopping_cart_items i
  join public.products p on p.id = i.product_id
  left join public.product_variants v on v.id = i.variant_id
  cross join lateral public.cart_product_state(i.product_id, i.variant_id) st
  where i.cart_id = p_cart_id;
  weight := least(v_weight, 2000000000);
  tax_rate := v_settings.tax_rate;
  tax := round(subtotal * tax_rate / 100);
  shipping_fee := 0;
  if p_shipping_mode = 'quote' then
    begin
      select q.quote_fee, q.quote_etd_min, q.quote_etd_max into shipping_fee, etd_min, etd_max
      from public.shipping_quote(p_shipping_method_id, p_province_code, p_city_code, weight, subtotal) q;
    exception when sqlstate '22023' then
      raise exception 'Ongkir ke tujuan ini belum tersedia. Pilih kurir atau tujuan lain, atau tanya admin.' using errcode = 'CT422';
    end;
  elsif p_shipping_mode is distinct from 'pickup' then
    raise exception 'Pilih cara menerima barang.' using errcode = 'CT422';
  end if;
  cod_fee := case when p_payment_method = 'cod' then v_settings.cod_fee else 0 end;
  total := subtotal + tax + shipping_fee + cod_fee;
  return next;
end
$$;

-- Pratinjau total dan cara bayar yang berlaku untuk pilihan saat ini.
create or replace function public.web_checkout_preview(
  p_shipping_mode text, p_shipping_method_id uuid default null, p_province_code text default null,
  p_city_code text default null, p_payment_method text default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  t record;
  v_cart uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'Silakan masuk dulu.' using errcode = 'CT401';
  end if;
  select c.id into v_cart from public.shopping_carts c
  where c.auth_user_id = (select auth.uid()) and c.cart_status = 'active';
  select * into t from public.web_checkout_totals(v_cart, p_shipping_mode, p_shipping_method_id, p_province_code, p_city_code, p_payment_method);
  return jsonb_build_object(
    'subtotal', t.subtotal, 'tax_rate', t.tax_rate, 'tax', t.tax, 'shipping_fee', t.shipping_fee,
    'etd_min', t.etd_min, 'etd_max', t.etd_max, 'cod_fee', t.cod_fee, 'total', t.total,
    'payments', (select coalesce(jsonb_agg(m.code order by m.pos), '[]'::jsonb)
      from (values ('bank_transfer', 1), ('qris', 2), ('cod', 3)) m(code, pos)
      where public.web_payment_allowed(m.code, p_shipping_mode, t.total - t.cod_fee)));
end
$$;

create or replace function public.web_checkout(
  p_idempotency_key uuid,
  p_expected_total numeric,
  p_payment_method text,
  p_shipping_mode text,
  p_shipping_method_id uuid default null,
  p_province_code text default null,
  p_city_code text default null)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_customer public.customers%rowtype;
  v_cart public.shopping_carts%rowtype;
  v_id uuid;
  v_owner uuid;
  v_method text;
  v_province text;
  v_city text;
  t record;
  r record;
begin
  if v_uid is null then
    raise exception 'Silakan masuk dulu.' using errcode = 'CT401';
  end if;
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  select * into v_customer from public.customers c where c.id = public.my_complete_customer();
  if not found then
    raise exception 'Lengkapi nama, WhatsApp, dan alamat dulu.' using errcode = 'CT422';
  end if;

  -- Kiriman ganda dengan kunci yang sama menunggu, lalu menerima pesanan yang sama.
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select o.id, o.customer_id into v_id, v_owner from public.orders o where o.idempotency_key = p_idempotency_key;
  if found then
    if v_owner is distinct from v_customer.id then
      raise exception 'idempotency key tidak valid' using errcode = '22023';
    end if;
    return v_id;
  end if;

  select * into v_cart from public.shopping_carts c
  where c.auth_user_id = v_uid and c.cart_status = 'active' for update;
  if not found or not exists (select 1 from public.shopping_cart_items i where i.cart_id = v_cart.id) then
    raise exception 'Keranjang kosong, atau pesanannya sudah dibuat.' using errcode = 'CT409';
  end if;
  -- Pesanan yang belum dibayar menahan stok, jadi jumlahnya dibatasi per pelanggan.
  if (select count(*) from public.orders o
      where o.customer_id = v_customer.id and o.source = 'web' and o.status = 'pending' and o.paid_amount = 0) >= 5 then
    raise exception 'Masih ada 5 pesanan yang belum dibayar. Selesaikan dulu, atau hubungi admin.' using errcode = 'CT409';
  end if;

  perform 1 from public.products p
  where p.id in (select i.product_id from public.shopping_cart_items i where i.cart_id = v_cart.id)
  order by p.id for update;
  perform 1 from public.product_variants v
  where v.id in (select i.variant_id from public.shopping_cart_items i where i.cart_id = v_cart.id)
  order by v.id for update;

  for r in
    select p.name || coalesce(' / ' || v.variant_name, '') as name, i.quantity, s.is_sellable, s.stock
    from public.shopping_cart_items i
    join public.products p on p.id = i.product_id
    left join public.product_variants v on v.id = i.variant_id
    cross join lateral public.cart_product_state(i.product_id, i.variant_id) s
    where i.cart_id = v_cart.id
  loop
    if not r.is_sellable then
      raise exception '% sudah tidak dijual. Hapus dari keranjang untuk melanjutkan.', r.name using errcode = 'CT409';
    elsif r.quantity > r.stock then
      raise exception 'Stok % hanya tersisa %. Sesuaikan jumlahnya.', r.name, r.stock using errcode = 'CT409';
    end if;
  end loop;

  select * into t from public.web_checkout_totals(v_cart.id, p_shipping_mode, p_shipping_method_id, p_province_code, p_city_code, p_payment_method);
  if not public.web_payment_allowed(p_payment_method, p_shipping_mode, t.total) then
    raise exception 'Cara bayar ini tidak berlaku untuk pesanan Anda. Pilih cara lain.' using errcode = 'CT422';
  end if;
  if p_expected_total is null or abs(p_expected_total - t.total) >= 1 then
    raise exception 'Total pesanan berubah. Periksa lagi, lalu kirim ulang.' using errcode = 'CT409';
  end if;

  -- Provinsi dan kota mengikuti tarif yang dipilih, supaya alamat kirim tidak berbeda dengan ongkirnya.
  v_province := v_customer.province;
  v_city := v_customer.city;
  if p_shipping_mode = 'quote' then
    select m.name into v_method from public.shipping_methods m where m.id = p_shipping_method_id;
    select x.province_name, coalesce(x.city_name, v_city) into v_province, v_city
    from public.shipping_method_rates x
    where x.shipping_method_id = p_shipping_method_id and x.is_active and x.province_code = p_province_code
      and (x.city_code is null or x.city_code = p_city_code)
    order by (x.city_code is not null) desc limit 1;
  end if;

  insert into public.orders (custom_order_id, source, status, idempotency_key, customer_id,
    recipient_name, recipient_phone, recipient_address, recipient_province, recipient_city,
    subtotal, tax_rate, tax_amount, shipping_fee, cod_fee, total_amount, remaining_balance,
    shipping_mode, shipping_method_id, shipping_method_name, shipping_province_code, shipping_city_code,
    total_weight_grams, payment_method, notes, created_by)
  values (public.next_order_number('web'), 'web', 'pending', p_idempotency_key, v_customer.id,
    v_customer.name, v_customer.phone,
    concat_ws(' ', v_customer.address, nullif(btrim(v_customer.postcode), '')), v_province, v_city,
    t.subtotal, t.tax_rate, t.tax, t.shipping_fee, t.cod_fee, t.total, t.total,
    p_shipping_mode, case when p_shipping_mode = 'quote' then p_shipping_method_id end, v_method,
    case when p_shipping_mode = 'quote' then p_province_code end, case when p_shipping_mode = 'quote' then p_city_code end,
    t.weight, p_payment_method, v_cart.order_notes, v_uid)
  returning id into v_id;

  insert into public.order_items (order_id, line_no, product_id, variant_id, product_name_snapshot,
    variant_name_snapshot, sku_snapshot, unit_weight_grams, quantity, price_at_purchase, line_total)
  select v_id, row_number() over (order by i.created_at, i.id), i.product_id, i.variant_id, p.name,
    v.variant_name, coalesce(v.sku, p.sku), coalesce(v.weight_grams, p.unit_weight_grams, 0), i.quantity,
    s.unit_price, s.unit_price * i.quantity
  from public.shopping_cart_items i
  join public.products p on p.id = i.product_id
  left join public.product_variants v on v.id = i.variant_id
  cross join lateral public.cart_product_state(i.product_id, i.variant_id) s
  where i.cart_id = v_cart.id;

  for r in
    select i.product_id, i.variant_id, i.quantity from public.shopping_cart_items i
    where i.cart_id = v_cart.id order by i.product_id, i.variant_id
  loop
    perform public.order_apply_stock(r.product_id, r.variant_id, -r.quantity);
  end loop;
  perform public.order_refresh_payment(v_id);

  update public.shopping_carts
  set cart_status = 'converted_to_order', customer_id = v_customer.id, updated_at = now()
  where id = v_cart.id;
  return v_id;
end
$$;

-- Riwayat pesanan pelanggan. Catatan internal, alasan batal, dan pembuat pesanan tidak ikut.
create or replace function public.my_orders()
returns table (id uuid, order_number text, created_at timestamptz, status text, item_count bigint, total numeric, remaining numeric)
language sql stable security definer set search_path = ''
as $$
  select o.id, o.custom_order_id, o.created_at, o.status,
    (select coalesce(sum(i.quantity), 0) from public.order_items i where i.order_id = o.id),
    o.total_amount, case when o.status in ('cancelled', 'Retur') then 0 else o.remaining_balance end
  from public.orders o
  join public.customers c on c.id = o.customer_id
  where c.auth_user_id = (select auth.uid())
  order by o.created_at desc
  limit 100
$$;

-- ---------------------------------------------------------------------------
-- Hak panggil
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name
    from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('my_complete_customer', 'save_my_profile', 'my_cart_id', 'my_cart_get', 'my_cart_add',
        'my_cart_update', 'my_cart_notes', 'guest_cart_claim', 'web_shipping_options', 'web_payment_allowed',
        'web_checkout_totals', 'web_checkout_preview', 'web_checkout', 'my_orders')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.name = 'guest_cart_claim' then
      execute format('grant execute on function %s to service_role', f.sig);
    elsif f.name not in ('my_complete_customer', 'my_cart_id', 'web_payment_allowed', 'web_checkout_totals') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
