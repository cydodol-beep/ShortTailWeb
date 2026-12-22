-- =============================================================================
-- ShortTail.id — 20261221000800_tax_discount_approval.sql
-- STATUS: DRAFT. Keputusan pemilik setelah Fase 7: PPN dan persetujuan diskon besar.
--  * PPN 11% DITAMBAHKAN di atas nilai barang setelah diskon. Ongkir dan COD tidak dikenai.
--  * Tarif disalin ke pesanan. Pesanan yang sudah ada tetap 0% (tidak berubah totalnya).
--  * Diskon di atas batas (awal 20%) perlu izin orders.approve_discount atau persetujuan
--    dari orang yang punya izin itu.
-- Idempotent. Jalankan setelah 0700. Jika 0600 dijalankan ulang, jalankan file ini lagi.
-- Rollback: drop fungsi dan tabel discount_approvals di sini, jalankan ulang 0600 dan 0700,
--   set store_settings.tax_rate = 0. Kolom pajak baru boleh dihapus hanya jika semua tax_amount = 0.
-- =============================================================================

-- Nilai awal hanya diisi saat pertama kali dijalankan; perubahan pemilik sesudahnya tidak ditimpa.
do $$
begin
  if not exists (select 1 from information_schema.columns
                 where table_schema = 'public' and table_name = 'store_settings' and column_name = 'discount_approval_percent') then
    alter table public.store_settings add column discount_approval_percent numeric(5,2) not null default 20
      check (discount_approval_percent >= 0 and discount_approval_percent <= 100);
    update public.store_settings set tax_rate = 11 where id = 1 and tax_rate = 0;
  end if;
end $$;

alter table public.orders add column if not exists tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100);
alter table public.orders add column if not exists tax_amount numeric(14,2) not null default 0 check (tax_amount >= 0);
alter table public.orders drop constraint if exists orders_total_consistent;
alter table public.orders add constraint orders_total_consistent
  check (total_amount = subtotal - discount_amount + tax_amount + shipping_fee + cod_fee);

-- ---------------------------------------------------------------------------
-- Permintaan persetujuan diskon
-- ---------------------------------------------------------------------------
create table if not exists public.discount_approvals (
  id uuid primary key default gen_random_uuid(),
  requested_by uuid not null references auth.users(id) on delete cascade,
  requester_name text,
  subtotal numeric(14,2) not null check (subtotal > 0),
  discount_amount numeric(14,2) not null check (discount_amount > 0 and discount_amount <= subtotal),
  cart_summary text not null,
  reason text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'cancelled')),
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  used_at timestamptz,
  order_id uuid references public.orders(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_discount_approvals_pending on public.discount_approvals(created_at) where status = 'pending';
create index if not exists idx_discount_approvals_requester on public.discount_approvals(requested_by);
create index if not exists idx_discount_approvals_order on public.discount_approvals(order_id);

alter table public.discount_approvals enable row level security;
revoke all on public.discount_approvals from anon, authenticated;
grant select on public.discount_approvals to authenticated;
drop policy if exists discount_approvals_select on public.discount_approvals;
create policy discount_approvals_select on public.discount_approvals
  for select to authenticated
  using (requested_by = (select auth.uid()) or (select public.has_admin_permission('orders.approve_discount')));

create or replace function public.request_discount_approval(
  p_subtotal numeric, p_discount_amount numeric, p_cart_summary text, p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('pos.checkout');
  v_id uuid;
begin
  perform public.order_require_permission('pos.apply_discount');
  if p_subtotal is null or p_discount_amount is null or p_discount_amount <= 0 or p_discount_amount > p_subtotal then
    raise exception 'nilai diskon tidak valid' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  -- Satu permintaan aktif per kasir: yang lama diganti.
  update public.discount_approvals a set status = 'cancelled' where a.requested_by = v_actor and a.status = 'pending';
  insert into public.discount_approvals (requested_by, requester_name, subtotal, discount_amount, cart_summary, reason)
  values (v_actor, (select coalesce(nullif(btrim(p.display_name), ''), u.email)
                    from auth.users u left join public.profiles p on p.id = u.id where u.id = v_actor),
          p_subtotal, p_discount_amount, left(coalesce(p_cart_summary, ''), 1000), left(btrim(p_reason), 300))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.decide_discount_approval(p_id uuid, p_approve boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.approve_discount');
  v_row public.discount_approvals%rowtype;
begin
  if p_approve is null then
    raise exception 'keputusan wajib diisi' using errcode = '22023';
  end if;
  select * into v_row from public.discount_approvals a where a.id = p_id for update;
  if not found or v_row.status <> 'pending' then
    raise exception 'permintaan ini sudah diputuskan atau dibatalkan' using errcode = '22023';
  end if;
  update public.discount_approvals a
     set status = case when p_approve then 'approved' else 'rejected' end, decided_by = v_actor, decided_at = now()
   where a.id = p_id;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, case when p_approve then 'discount.approved' else 'discount.rejected' end, 'discount_approval', p_id::text,
          format('diskon %s dari %s, alasan: %s', v_row.discount_amount, v_row.subtotal, v_row.reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Checkout: versi 0600 + PPN + persetujuan diskon. Tanda tangan bertambah satu argumen,
-- jadi versi lama dihapus supaya PostgREST tidak bingung memilih.
-- ---------------------------------------------------------------------------
drop function if exists public.pos_save_order(uuid,jsonb,numeric,text,text,numeric,numeric,numeric[],uuid,text,text,text,text,text,text,uuid,text,text,numeric,text,uuid,timestamptz,boolean);
create or replace function public.pos_save_order(
  p_idempotency_key uuid,
  p_items jsonb,
  p_expected_total numeric,
  p_payment_method text,
  p_payment_mode text default 'unpaid',
  p_deposit_percentage numeric default null,
  p_deposit_amount numeric default null,
  p_discount_tiers numeric[] default '{}',
  p_customer_id uuid default null,
  p_recipient_name text default null,
  p_recipient_phone text default null,
  p_recipient_address text default null,
  p_recipient_province text default null,
  p_recipient_city text default null,
  p_shipping_mode text default 'pickup',
  p_shipping_method_id uuid default null,
  p_shipping_province_code text default null,
  p_shipping_city_code text default null,
  p_manual_shipping_fee numeric default null,
  p_notes text default null,
  p_order_id uuid default null,
  p_expected_updated_at timestamptz default null,
  p_refund_excess boolean default false,
  p_discount_approval_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_order public.orders%rowtype;
  v_id uuid;
  v_old_ids uuid[] := '{}';
  v_settings public.store_settings%rowtype;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  v_old_item public.order_items%rowtype;
  r record;
  v_pid uuid;
  v_vid uuid;
  v_oid uuid;
  v_qty integer;
  v_price numeric;
  v_weight integer;
  v_gross numeric;
  v_dtype text;
  v_dvalue numeric;
  v_ddisc numeric;
  v_subtotal numeric := 0;
  v_item_disc numeric := 0;
  v_net numeric;
  v_total_weight bigint := 0;
  v_has_discount boolean := false;
  v_tier numeric;
  v_tier_no integer := 0;
  v_tier_amount numeric;
  v_fee numeric := 0;
  v_quoted numeric;
  v_method_name text;
  v_cod numeric := 0;
  v_total numeric;
  v_dep numeric := 0;
  v_excess numeric;
  v_tax_rate numeric;
  v_tax numeric;
  v_disc numeric;
begin
  v_actor := public.order_require_permission('pos.checkout');
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'keranjang kosong' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > 200 then
    raise exception 'maksimal 200 baris per pesanan' using errcode = '22023';
  end if;
  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer', 'qris', 'cod') then
    raise exception 'metode pembayaran tidak valid' using errcode = '22023';
  end if;
  if coalesce(p_shipping_mode, '') not in ('pickup', 'quote', 'manual') then
    raise exception 'mode pengiriman tidak valid' using errcode = '22023';
  end if;

  -- Pengiriman ganda: request kedua dengan kunci yang sama menunggu, lalu menerima pesanan yang sama.
  if p_order_id is null then
    perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
    select o.id into v_id from public.orders o where o.idempotency_key = p_idempotency_key;
    if found then
      return v_id;
    end if;
  else
    perform public.order_require_permission('orders.update_status');
    select * into v_order from public.orders o where o.id = p_order_id for update;
    if not found then
      raise exception 'pesanan tidak ditemukan' using errcode = '22023';
    end if;
    if v_order.status not in ('quot/unpaid', 'pending', 'paid') then
      raise exception 'pesanan berstatus % tidak bisa diubah', v_order.status using errcode = '22023';
    end if;
    if p_expected_updated_at is distinct from v_order.updated_at then
      raise exception 'pesanan sudah diubah pengguna lain; muat ulang dulu' using errcode = '40001';
    end if;
    v_id := p_order_id;
    select coalesce(array_agg(i.id), '{}') into v_old_ids from public.order_items i where i.order_id = v_id;
  end if;

  if p_customer_id is not null and not exists (select 1 from public.customers c where c.id = p_customer_id) then
    raise exception 'pelanggan tidak ditemukan' using errcode = '22023';
  end if;

  -- Kunci semua produk terkait dalam urutan tetap sebelum membaca harga dan stok.
  perform 1 from public.products p
   where p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e
                  union select i.product_id from public.order_items i where i.order_id = v_id)
   order by p.id for update;

  select * into v_settings from public.store_settings s where s.id = 1;

  if p_order_id is null then
    insert into public.orders (custom_order_id, source, status, idempotency_key, payment_method, created_by)
    values (public.next_order_number('pos'), 'pos', 'quot/unpaid', p_idempotency_key, p_payment_method, v_actor)
    returning id into v_id;
  end if;

  -- Item: harga selalu dari database.
  for r in select e.value as item, e.ordinality as line_no from jsonb_array_elements(p_items) with ordinality e loop
    v_pid := (r.item ->> 'product_id')::uuid;
    v_vid := (r.item ->> 'variant_id')::uuid;
    v_oid := (r.item ->> 'order_item_id')::uuid;
    v_qty := (r.item ->> 'quantity')::integer;
    v_dtype := coalesce(r.item ->> 'discount_type', 'none');
    v_dvalue := coalesce((r.item ->> 'discount_value')::numeric, 0);

    if v_qty is null or v_qty < 1 or v_qty > 100000 then
      raise exception 'jumlah tidak valid pada baris %', r.line_no using errcode = '22023';
    end if;
    select * into v_product from public.products p where p.id = v_pid;
    if not found then
      raise exception 'produk pada baris % tidak ditemukan', r.line_no using errcode = '22023';
    end if;
    if v_product.has_variants <> (v_vid is not null) then
      raise exception 'pilihan varian tidak sesuai untuk %', v_product.name using errcode = '22023';
    end if;
    v_variant := null;
    if v_vid is not null then
      select * into v_variant from public.product_variants v where v.id = v_vid and v.product_id = v_pid;
      if not found then
        raise exception 'varian tidak ditemukan untuk %', v_product.name using errcode = '22023';
      end if;
    end if;

    if v_oid is not null then
      select * into v_old_item from public.order_items i
       where i.id = v_oid and i.id = any (v_old_ids) and i.product_id = v_pid and i.variant_id is not distinct from v_vid;
      if not found then
        raise exception 'baris pesanan lama tidak cocok' using errcode = '22023';
      end if;
      v_price := v_old_item.price_at_purchase;
      v_weight := v_old_item.unit_weight_grams;
    else
      if not v_product.is_active or (v_vid is not null and not v_variant.is_active) then
        raise exception '% sudah tidak aktif', v_product.name using errcode = '22023';
      end if;
      v_price := v_product.base_price + coalesce(v_variant.price_adjustment, 0);
      if v_price < 0 then
        raise exception 'harga % tidak valid', v_product.name using errcode = '22023';
      end if;
      v_weight := coalesce(v_variant.weight_grams, v_product.unit_weight_grams, 0);
    end if;

    v_gross := v_price * v_qty;
    case v_dtype
      when 'none' then
        v_dvalue := 0;
        v_ddisc := 0;
      when 'percent' then
        v_dvalue := round(v_dvalue, 2);
        if v_dvalue <= 0 or v_dvalue > 100 then
          raise exception 'diskon persen pada baris % harus di atas 0 sampai 100', r.line_no using errcode = '22023';
        end if;
        v_ddisc := least(round(v_gross * v_dvalue / 100), v_gross);
      when 'amount' then
        v_dvalue := round(v_dvalue);
        if v_dvalue <= 0 or v_dvalue > v_gross then
          raise exception 'diskon rupiah pada baris % melebihi harga', r.line_no using errcode = '22023';
        end if;
        v_ddisc := v_dvalue;
      when 'free' then
        v_dvalue := 0;
        v_ddisc := v_gross;
      else
        raise exception 'jenis diskon tidak valid' using errcode = '22023';
    end case;
    v_has_discount := v_has_discount or v_dtype <> 'none';

    insert into public.order_items (order_id, line_no, product_id, variant_id, product_name_snapshot,
      variant_name_snapshot, sku_snapshot, unit_weight_grams, quantity, price_at_purchase,
      discount_type, discount_value, discount_amount, line_total)
    values (v_id, r.line_no, v_pid, v_vid, v_product.name, v_variant.variant_name,
      coalesce(v_variant.sku, v_product.sku), v_weight, v_qty, v_price, v_dtype, v_dvalue, v_ddisc, v_gross - v_ddisc);

    v_subtotal := v_subtotal + v_gross;
    v_item_disc := v_item_disc + v_ddisc;
    v_total_weight := v_total_weight + v_weight::bigint * v_qty;
  end loop;

  -- Stok: hanya selisih (baru - lama) yang dipotong atau dikembalikan.
  for r in
    select i.product_id, i.variant_id,
           sum(case when i.id = any (v_old_ids) then i.quantity else -i.quantity end)::integer as delta
    from public.order_items i where i.order_id = v_id
    group by i.product_id, i.variant_id
    order by i.product_id, i.variant_id
  loop
    perform public.order_apply_stock(r.product_id, r.variant_id, r.delta);
  end loop;
  delete from public.order_items i where i.id = any (v_old_ids);

  -- Diskon global bertingkat, dihitung berurutan setelah diskon item.
  v_net := v_subtotal - v_item_disc;
  delete from public.order_promotions op where op.order_id = v_id;
  if coalesce(array_length(p_discount_tiers, 1), 0) > 5 then
    raise exception 'maksimal 5 tingkat diskon' using errcode = '22023';
  end if;
  foreach v_tier in array coalesce(p_discount_tiers, '{}') loop
    v_tier := round(v_tier, 2);
    if v_tier is null or v_tier <= 0 or v_tier > 100 then
      raise exception 'diskon global harus di atas 0 sampai 100 persen' using errcode = '22023';
    end if;
    v_tier_no := v_tier_no + 1;
    v_tier_amount := least(round(v_net * v_tier / 100), v_net);
    v_net := v_net - v_tier_amount;
    v_has_discount := true;
    insert into public.order_promotions (order_id, tier_no, percent, amount) values (v_id, v_tier_no, v_tier, v_tier_amount);
  end loop;
  if v_has_discount then
    perform public.order_require_permission('pos.apply_discount');
  end if;

  -- Diskon di atas batas: butuh izin orders.approve_discount, atau persetujuan yang cocok.
  -- Edit yang tidak menambah diskon (rupiah maupun persen) tidak perlu persetujuan lagi.
  v_disc := v_subtotal - v_net;
  if v_disc * 100 > v_settings.discount_approval_percent * v_subtotal
     and not public.has_admin_permission('orders.approve_discount')
     and not (p_order_id is not null and v_disc <= v_order.discount_amount
              and v_disc * v_order.subtotal <= v_order.discount_amount * v_subtotal) then
    if p_discount_approval_id is null then
      raise exception 'diskon melebihi batas % persen; perlu persetujuan supervisor', v_settings.discount_approval_percent using errcode = '42501';
    end if;
    -- Terikat ke kasir yang meminta, nilai barang yang sama, dan hanya sekali pakai.
    update public.discount_approvals a set used_at = now(), order_id = v_id
     where a.id = p_discount_approval_id and a.requested_by = v_actor and a.status = 'approved' and a.used_at is null
       and a.decided_at > now() - interval '12 hours'
       and a.subtotal = v_subtotal and a.discount_amount >= v_disc;
    if not found then
      raise exception 'persetujuan diskon tidak berlaku untuk keranjang ini; minta persetujuan baru' using errcode = '42501';
    end if;
  end if;

  -- PPN ditambahkan di atas nilai barang setelah diskon; ongkir dan biaya COD tidak dikenai.
  -- Pesanan lama tetap memakai tarif saat dibuat.
  v_tax_rate := case when p_order_id is null then v_settings.tax_rate else v_order.tax_rate end;
  v_tax := round(v_net * v_tax_rate / 100);

  -- Ongkir. Tarif sistem memakai shipping_quote yang sama dengan WebStore.
  if v_total_weight > 2000000000 then
    raise exception 'berat pesanan tidak valid' using errcode = '22023';
  end if;
  if p_shipping_method_id is not null and p_shipping_mode <> 'pickup' then
    select m.name into v_method_name from public.shipping_methods m where m.id = p_shipping_method_id;
    if not found then
      raise exception 'metode pengiriman tidak ditemukan' using errcode = '22023';
    end if;
  end if;
  if p_shipping_mode = 'quote' then
    select q.quote_fee into v_fee
    from public.shipping_quote(p_shipping_method_id, p_shipping_province_code, p_shipping_city_code, v_total_weight::integer, v_net) q;
  elsif p_shipping_mode = 'manual' then
    if p_manual_shipping_fee is null or p_manual_shipping_fee < 0 then
      raise exception 'ongkir manual tidak valid' using errcode = '22023';
    end if;
    v_fee := round(p_manual_shipping_fee);
    if p_shipping_method_id is not null and p_shipping_province_code is not null then
      begin
        select q.quote_fee into v_quoted
        from public.shipping_quote(p_shipping_method_id, p_shipping_province_code, p_shipping_city_code, v_total_weight::integer, v_net) q;
      exception when sqlstate '22023' then
        v_quoted := null; -- tarif sistem memang tidak tersedia
      end;
    end if;
  end if;

  if p_payment_method = 'cod' then
    if not v_settings.enable_cod then
      raise exception 'COD tidak aktif' using errcode = '22023';
    end if;
    v_cod := v_settings.cod_fee;
  end if;
  if p_payment_method = 'bank_transfer' and not v_settings.bank_transfer_enabled then
    raise exception 'transfer bank tidak aktif' using errcode = '22023';
  end if;

  v_total := v_net + v_tax + v_fee + v_cod;
  if p_payment_method = 'qris' and not public.is_qris_eligible(v_total) then
    raise exception 'QRIS tidak berlaku untuk total ini' using errcode = '22023';
  end if;
  if p_expected_total is null or abs(p_expected_total - v_total) >= 1 then
    raise exception 'total berubah menjadi Rp %. Periksa harga dan ongkir, lalu coba lagi', v_total using errcode = '40001';
  end if;

  update public.orders o set
    customer_id = p_customer_id,
    recipient_name = nullif(btrim(p_recipient_name), ''),
    recipient_phone = nullif(btrim(p_recipient_phone), ''),
    recipient_address = nullif(btrim(p_recipient_address), ''),
    recipient_province = nullif(btrim(p_recipient_province), ''),
    recipient_city = nullif(btrim(p_recipient_city), ''),
    subtotal = v_subtotal,
    item_discount_amount = v_item_disc,
    discount_amount = v_subtotal - v_net,
    tax_rate = v_tax_rate,
    tax_amount = v_tax,
    shipping_fee = v_fee,
    cod_fee = v_cod,
    total_amount = v_total,
    shipping_mode = p_shipping_mode,
    shipping_method_id = case when p_shipping_mode = 'pickup' then null else p_shipping_method_id end,
    shipping_method_name = v_method_name,
    shipping_province_code = case when p_shipping_mode = 'pickup' then null else p_shipping_province_code end,
    shipping_city_code = case when p_shipping_mode = 'pickup' then null else p_shipping_city_code end,
    shipping_quoted_fee = v_quoted,
    total_weight_grams = v_total_weight::integer,
    payment_method = p_payment_method,
    notes = nullif(btrim(p_notes), '')
  where o.id = v_id;

  if p_order_id is null then
    -- Pembayaran awal
    case coalesce(p_payment_mode, '')
      when 'unpaid' then v_dep := 0;
      when 'full' then
        if p_payment_method = 'cod' then
          raise exception 'COD dibayar saat barang diterima' using errcode = '22023';
        end if;
        v_dep := v_total;
      when 'deposit' then
        v_dep := case when p_deposit_percentage is not null
                      then round(v_total * round(p_deposit_percentage, 2) / 100)
                      else round(p_deposit_amount) end;
        if v_dep is null or v_dep <= 0 or v_dep >= v_total then
          raise exception 'DP harus di atas 0 dan di bawah total' using errcode = '22023';
        end if;
        update public.orders o set is_deposit = true, deposit_amount = v_dep,
          deposit_percentage = round(p_deposit_percentage, 2) where o.id = v_id;
      else
        raise exception 'mode pembayaran tidak valid' using errcode = '22023';
    end case;
    if v_dep > 0 then
      insert into public.order_payments (order_id, payment_method, amount, payment_status, paid_at, created_by, bank_name, account_name)
      values (v_id, case when p_payment_method = 'cod' then 'cash' else p_payment_method end, v_dep, 'paid', now(), v_actor,
        case when p_payment_method = 'bank_transfer' then v_settings.bank_name end,
        case when p_payment_method = 'bank_transfer' then v_settings.bank_account_name end);
    end if;
    if p_payment_mode = 'deposit' or p_payment_method = 'cod' then
      update public.orders o set status = 'pending' where o.id = v_id;
    end if;
  else
    -- Edit: uang yang sudah masuk tetap tercatat. Kelebihan bayar harus dikembalikan secara eksplisit.
    v_excess := v_order.paid_amount - v_total;
    if v_excess > 0 then
      if not coalesce(p_refund_excess, false) then
        raise exception 'total baru lebih kecil dari uang diterima; kelebihan Rp % harus dikembalikan', v_excess using errcode = '22023';
      end if;
      perform public.order_require_permission('orders.refund');
      insert into public.order_payments (order_id, payment_method, amount, payment_status, paid_at, created_by)
      values (v_id, 'cash', v_excess, 'refunded', now(), v_actor);
    end if;
  end if;
  perform public.order_refresh_payment(v_id);

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, case when p_order_id is null then 'order.created' else 'order.updated' end, 'order', v_id::text,
          format('total %s, diskon %s, PPN %s, ongkir %s', v_total, v_disc, v_tax, v_fee));
  if p_shipping_mode = 'manual' then
    insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
    values (v_actor, 'order.shipping_overridden', 'order', v_id::text,
            format('ongkir manual %s, tarif sistem %s', v_fee, coalesce(v_quoted::text, 'tidak ada')));
  end if;
  return v_id;
end;
$$;

-- Struk publik: versi 0700 + PPN.
create or replace function public.public_receipt(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'number', o.custom_order_id,
    'created_at', o.created_at,
    'status', o.status,
    'customer', jsonb_build_object(
      -- Data pelanggan terbaru; snapshot pesanan hanya jika pelanggan tidak terdaftar.
      'name', coalesce(c.name, o.recipient_name),
      'phone_masked', case
        when p.digits is null then null
        when length(p.digits) < 9 then repeat('*', length(p.digits))
        else left(p.digits, 4) || repeat('*', length(p.digits) - 8) || right(p.digits, 4) end,
      'city', o.recipient_city,
      'province', o.recipient_province),
    'items', (select jsonb_agg(jsonb_build_object(
        'name', i.product_name_snapshot,
        'variant', i.variant_name_snapshot,
        'quantity', i.quantity,
        'price', i.price_at_purchase,
        'discount_type', i.discount_type,
        'discount_value', i.discount_value,
        'discount_amount', i.discount_amount,
        'line_total', i.line_total) order by i.line_no)
      from public.order_items i where i.order_id = o.id),
    'tiers', coalesce((select jsonb_agg(t.percent order by t.tier_no)
      from public.order_promotions t where t.order_id = o.id), '[]'::jsonb),
    'subtotal', o.subtotal,
    'item_discount', o.item_discount_amount,
    'global_discount', o.discount_amount - o.item_discount_amount,
    'tax_rate', o.tax_rate,
    'tax_amount', o.tax_amount,
    'shipping_mode', o.shipping_mode,
    'shipping_name', o.shipping_method_name,
    'shipping_fee', o.shipping_fee,
    'cod_fee', o.cod_fee,
    'total', o.total_amount,
    'paid', o.paid_amount,
    'remaining', o.remaining_balance,
    'is_deposit', o.is_deposit,
    'payment_method', o.payment_method,
    'store', jsonb_build_object(
      'name', s.store_name,
      'logo_url', s.store_logo_url,
      'phone', s.store_phone,
      'address', concat_ws(', ', nullif(s.store_address, ''), nullif(s.store_city, ''), nullif(s.store_province, '')),
      'footer', s.receipt_footer,
      'items_per_page', s.print_items_per_page),
    -- Cara bayar hanya selama masih ada tagihan dan pesanan belum ditutup.
    'bank', case when d.due and s.bank_transfer_enabled and nullif(btrim(s.bank_account_number), '') is not null then
      jsonb_build_object('name', s.bank_name, 'number', s.bank_account_number, 'holder', s.bank_account_name) end,
    'qris', case when d.due and public.is_qris_eligible(o.total_amount) and nullif(btrim(s.qris_image_url), '') is not null then
      jsonb_build_object('image_url', s.qris_image_url, 'name', s.qris_name, 'nmid', s.qris_nmid) end
  )
  from public.orders o
  join public.store_settings s on s.id = 1
  left join public.customers c on c.id = o.customer_id
  cross join lateral (
    select nullif(regexp_replace(coalesce(c.phone, o.recipient_phone, ''), '\D', '', 'g'), '') as digits
  ) p
  cross join lateral (
    select o.remaining_balance > 0 and o.status not in ('cancelled', 'Retur') as due
  ) d
  where o.id = p_order_id
$$;

revoke all on function public.pos_save_order(uuid,jsonb,numeric,text,text,numeric,numeric,numeric[],uuid,text,text,text,text,text,text,uuid,text,text,numeric,text,uuid,timestamptz,boolean,uuid) from public, anon;
grant execute on function public.pos_save_order(uuid,jsonb,numeric,text,text,numeric,numeric,numeric[],uuid,text,text,text,text,text,text,uuid,text,text,numeric,text,uuid,timestamptz,boolean,uuid) to authenticated;
revoke all on function public.request_discount_approval(numeric, numeric, text, text) from public, anon;
grant execute on function public.request_discount_approval(numeric, numeric, text, text) to authenticated;
revoke all on function public.decide_discount_approval(uuid, boolean) from public, anon;
grant execute on function public.decide_discount_approval(uuid, boolean) to authenticated;
revoke all on function public.public_receipt(uuid) from public;
grant execute on function public.public_receipt(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
