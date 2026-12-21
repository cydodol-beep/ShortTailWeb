-- =============================================================================
-- ShortTail.id — 20261221000600_orders_pos.sql
-- STATUS: DRAFT. Fase 6: POS dan siklus pesanan.
-- Sumber: blueprint V2_Updated 3.6, 3.11C, 3.11D, 5.2, 5.3.
-- Prinsip:
--  * Klien tidak punya hak tulis ke tabel pesanan. Semua lewat RPC di bawah.
--  * Server menghitung ulang harga, diskon, ongkir, DP, dan sisa. Klien hanya mengirim
--    p_expected_total; jika berbeda, transaksi ditolak (kasir melihat harga yang salah).
--  * Pesanan, item, pembayaran, dan stok berubah dalam satu transaksi.
--  * Urutan kunci: pesanan -> produk (urut id) -> penomoran. Jangan dibalik (deadlock).
--  * Tidak ada kolom JSON. p_items jsonb hanya argumen RPC dan dipetakan ke kolom.
-- Sumber pesanan: 'pos' atau 'web'.
-- Pajak (store_settings.tax_rate) belum dihitung: blueprint 3.6 tidak punya kolom pajak.
-- Idempotent.
-- Rollback: drop fungsi di file ini, lalu tabel order_* dan orders (hanya jika belum ada data).
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------
create table if not exists public.order_number_counters (
  source text not null,
  order_day date not null,
  last_number integer not null,
  primary key (source, order_day)
);

create table if not exists public.orders (
  id uuid primary key default gen_random_uuid(),
  custom_order_id text not null unique,
  source text not null check (source in ('pos', 'web')),
  status text not null check (status in (
    'quot/unpaid', 'paid', 'Partial/Batch packed', 'konsinyasi', 'packed',
    'pending', 'shipped', 'completed', 'cancelled', 'Retur')),
  idempotency_key uuid not null unique,
  customer_id uuid references public.customers(id) on delete set null,
  -- Snapshot penerima
  recipient_name text,
  recipient_phone text,
  recipient_address text,
  recipient_province text,
  recipient_city text,
  -- Uang. subtotal = sebelum diskon; discount_amount = diskon item + diskon global.
  subtotal numeric(14,2) not null default 0 check (subtotal >= 0),
  item_discount_amount numeric(14,2) not null default 0 check (item_discount_amount >= 0),
  discount_amount numeric(14,2) not null default 0 check (discount_amount >= 0 and discount_amount <= subtotal),
  shipping_fee numeric(14,2) not null default 0 check (shipping_fee >= 0),
  cod_fee numeric(14,2) not null default 0 check (cod_fee >= 0),
  total_amount numeric(14,2) not null default 0,
  -- Pengiriman
  shipping_mode text not null default 'pickup' check (shipping_mode in ('pickup', 'quote', 'manual')),
  shipping_method_id uuid references public.shipping_methods(id) on delete set null,
  shipping_method_name text,
  shipping_province_code text,
  shipping_city_code text,
  shipping_quoted_fee numeric(14,2),   -- tarif sistem saat ongkir diisi manual (untuk audit)
  total_weight_grams integer not null default 0 check (total_weight_grams >= 0),
  -- Pembayaran
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'qris', 'cod')),
  is_deposit boolean not null default false,
  deposit_percentage numeric(5,2) check (deposit_percentage > 0 and deposit_percentage < 100),
  deposit_amount numeric(14,2) not null default 0 check (deposit_amount >= 0),
  paid_amount numeric(14,2) not null default 0 check (paid_amount >= 0),
  remaining_balance numeric(14,2) not null default 0 check (remaining_balance >= 0),
  is_full_payment boolean not null default false,
  notes text,
  stock_restored boolean not null default false,
  close_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint orders_total_consistent check (total_amount = subtotal - discount_amount + shipping_fee + cod_fee)
);
create index if not exists idx_orders_created_desc on public.orders(created_at desc);
create index if not exists idx_orders_status_created on public.orders(status, created_at desc);
create index if not exists idx_orders_customer on public.orders(customer_id);
create index if not exists idx_orders_shipping_method on public.orders(shipping_method_id);
create index if not exists idx_orders_open_balance on public.orders(created_at desc) where remaining_balance > 0;

-- Produk yang sudah pernah dipesan tidak bisa dihapus (nonaktifkan saja), agar riwayat dan
-- pengembalian stok tetap benar.
create table if not exists public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  line_no integer not null,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  product_name_snapshot text not null,
  variant_name_snapshot text,
  sku_snapshot text,
  unit_weight_grams integer not null default 0,
  quantity integer not null check (quantity > 0),
  price_at_purchase numeric(12,2) not null check (price_at_purchase >= 0),
  discount_type text not null default 'none' check (discount_type in ('none', 'percent', 'amount', 'free')),
  discount_value numeric(14,2) not null default 0 check (discount_value >= 0),
  discount_amount numeric(14,2) not null default 0,
  line_total numeric(14,2) not null check (line_total >= 0),
  constraint order_items_line_consistent check (line_total = price_at_purchase * quantity - discount_amount)
);
create index if not exists idx_order_items_order on public.order_items(order_id, line_no);
create index if not exists idx_order_items_product on public.order_items(product_id);
create index if not exists idx_order_items_variant on public.order_items(variant_id);

-- Diskon global bertingkat: satu baris per tingkat (contoh 25% + 5% = dua baris).
create table if not exists public.order_promotions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  tier_no integer not null check (tier_no > 0),
  percent numeric(5,2) not null check (percent > 0 and percent <= 100),
  amount numeric(14,2) not null check (amount >= 0),
  constraint order_promotions_tier_unique unique (order_id, tier_no)
);

create table if not exists public.order_payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  idempotency_key uuid unique,
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'qris', 'cod')),
  amount numeric(14,2) not null check (amount > 0),
  payment_status text not null default 'paid' check (payment_status in ('pending', 'paid', 'refunded')),
  provider_reference text,
  bank_name text,
  account_number_masked text,
  account_name text,
  qris_reference text,
  paid_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_order_payments_order on public.order_payments(order_id, created_at);

create table if not exists public.order_status_history (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  from_status text,
  to_status text not null,
  actor_user_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp() -- bukan now(): dua status bisa terjadi dalam satu transaksi
);
create index if not exists idx_order_status_history_order on public.order_status_history(order_id, created_at);

drop trigger if exists trg_orders_touch on public.orders;
create trigger trg_orders_touch before update on public.orders
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_order_payments_touch on public.order_payments;
create trigger trg_order_payments_touch before update on public.order_payments
  for each row execute function public.touch_updated_at();

create or replace function public.orders_log_status()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.order_status_history (order_id, to_status, actor_user_id)
    values (new.id, new.status, (select auth.uid()));
  elsif new.status is distinct from old.status then
    insert into public.order_status_history (order_id, from_status, to_status, actor_user_id)
    values (new.id, old.status, new.status, (select auth.uid()));
  end if;
  return null;
end;
$$;
drop trigger if exists trg_orders_log_status on public.orders;
create trigger trg_orders_log_status after insert or update on public.orders
  for each row execute function public.orders_log_status();

-- ---------------------------------------------------------------------------
-- RLS: baca dengan orders.view. Tidak ada hak tulis langsung untuk siapa pun.
-- ---------------------------------------------------------------------------
alter table public.order_number_counters enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_promotions enable row level security;
alter table public.order_payments enable row level security;
alter table public.order_status_history enable row level security;

revoke all on public.order_number_counters, public.orders, public.order_items, public.order_promotions,
  public.order_payments, public.order_status_history from anon, authenticated;
grant select on public.orders, public.order_items, public.order_promotions,
  public.order_payments, public.order_status_history to authenticated;

drop policy if exists orders_admin_select on public.orders;
create policy orders_admin_select on public.orders
  for select to authenticated using ((select public.has_admin_permission('orders.view')));
drop policy if exists order_items_admin_select on public.order_items;
create policy order_items_admin_select on public.order_items
  for select to authenticated using ((select public.has_admin_permission('orders.view')));
drop policy if exists order_promotions_admin_select on public.order_promotions;
create policy order_promotions_admin_select on public.order_promotions
  for select to authenticated using ((select public.has_admin_permission('orders.view')));
drop policy if exists order_payments_admin_select on public.order_payments;
create policy order_payments_admin_select on public.order_payments
  for select to authenticated using ((select public.has_admin_permission('orders.view')));
drop policy if exists order_status_history_admin_select on public.order_status_history;
create policy order_status_history_admin_select on public.order_status_history
  for select to authenticated using ((select public.has_admin_permission('orders.view')));

-- ---------------------------------------------------------------------------
-- Fungsi internal (tidak bisa dipanggil klien)
-- ---------------------------------------------------------------------------
create or replace function public.order_require_permission(p_code text)
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
begin
  if v_actor is null then
    raise exception 'unauthenticated' using errcode = '42501';
  end if;
  if not public.has_admin_permission(p_code) then
    raise exception 'forbidden: %', p_code using errcode = '42501';
  end if;
  return v_actor;
end;
$$;

-- Ubah stok satu produk/varian. Pemanggil wajib sudah mengunci baris products.
create or replace function public.order_apply_stock(p_product_id uuid, p_variant_id uuid, p_delta integer)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_stock integer;
  v_name text;
begin
  if p_delta = 0 then
    return;
  end if;
  if p_variant_id is not null then
    select v.stock_quantity, p.name || ' / ' || v.variant_name into v_stock, v_name
    from public.product_variants v join public.products p on p.id = v.product_id
    where v.id = p_variant_id and v.product_id = p_product_id
    for update of v;
  else
    select p.stock_quantity, p.name into v_stock, v_name from public.products p where p.id = p_product_id;
  end if;
  if v_stock + p_delta < 0 then
    raise exception 'stok tidak cukup: % (tersedia %, kurang %)', v_name, v_stock, -(v_stock + p_delta)
      using errcode = '23514';
  end if;
  if p_variant_id is not null then
    update public.product_variants set stock_quantity = v_stock + p_delta where id = p_variant_id;
    update public.products
       set stock_quantity = (select coalesce(sum(v.stock_quantity), 0) from public.product_variants v where v.product_id = p_product_id)
     where id = p_product_id;
  else
    update public.products set stock_quantity = v_stock + p_delta where id = p_product_id;
  end if;
end;
$$;

-- Kembalikan stok seluruh item pesanan, tepat satu kali.
create or replace function public.order_restore_stock(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r record;
begin
  if (select o.stock_restored from public.orders o where o.id = p_order_id) then
    return;
  end if;
  perform 1 from public.products p
   where p.id in (select i.product_id from public.order_items i where i.order_id = p_order_id)
   order by p.id for update;
  for r in
    select i.product_id, i.variant_id, sum(i.quantity)::integer as qty
    from public.order_items i where i.order_id = p_order_id
    group by i.product_id, i.variant_id
    order by i.product_id, i.variant_id
  loop
    perform public.order_apply_stock(r.product_id, r.variant_id, r.qty);
  end loop;
  update public.orders set stock_restored = true where id = p_order_id;
end;
$$;

-- Hitung ulang uang masuk, sisa, dan status bayar dari order_payments.
create or replace function public.order_refresh_payment(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_paid numeric;
begin
  select coalesce(sum(case p.payment_status when 'paid' then p.amount when 'refunded' then -p.amount else 0 end), 0)
    into v_paid
  from public.order_payments p where p.order_id = p_order_id;

  update public.orders o
     set paid_amount = v_paid,
         remaining_balance = greatest(o.total_amount - v_paid, 0),
         is_full_payment = v_paid >= o.total_amount,
         is_deposit = o.is_deposit or (v_paid > 0 and v_paid < o.total_amount),
         status = case
           when v_paid >= o.total_amount and o.status in ('quot/unpaid', 'pending') then 'paid'
           when v_paid < o.total_amount and o.status = 'paid' then 'pending'
           else o.status end
   where o.id = p_order_id;
end;
$$;

create or replace function public.next_order_number(p_source text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_day date := (now() at time zone 'Asia/Jakarta')::date;
  v_no integer;
begin
  insert into public.order_number_counters as c (source, order_day, last_number)
  values (p_source, v_day, 1)
  on conflict (source, order_day) do update set last_number = c.last_number + 1
  returning c.last_number into v_no;
  return upper(p_source) || '-' || to_char(v_day, 'YYYYMMDD') || '-'
         || case when v_no < 10000 then lpad(v_no::text, 4, '0') else v_no::text end;
end;
$$;

-- Perpindahan status manual yang diizinkan. 'Partial/Batch packed' diatur oleh packing (Fase 7),
-- 'konsinyasi' oleh modul konsinyasi (Fase 8), 'cancelled' dan 'Retur' lewat close_order.
create or replace function public.order_status_can_move(p_from text, p_to text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select case p_from
    when 'quot/unpaid' then p_to in ('pending', 'paid', 'packed')
    when 'pending' then p_to in ('quot/unpaid', 'paid', 'packed')
    when 'paid' then p_to in ('packed', 'shipped', 'completed')
    when 'Partial/Batch packed' then p_to in ('packed')
    when 'packed' then p_to in ('shipped', 'completed')
    when 'shipped' then p_to in ('completed')
    else false end
$$;

-- ---------------------------------------------------------------------------
-- RPC: buat atau ubah pesanan (atomik)
--   p_order_id null  = checkout baru (pos.checkout)
--   p_order_id diisi = ubah pesanan (pos.checkout + orders.update_status), hanya selisih stok yang diterapkan
-- p_items: [{product_id, variant_id, quantity, discount_type, discount_value, order_item_id}]
--   order_item_id hanya untuk edit: baris itu memakai harga saat pembelian, bukan harga sekarang.
-- ---------------------------------------------------------------------------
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
  p_refund_excess boolean default false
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

  v_total := v_net + v_fee + v_cod;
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
          format('total %s, diskon %s, ongkir %s', v_total, v_subtotal - v_net, v_fee));
  if p_shipping_mode = 'manual' then
    insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
    values (v_actor, 'order.shipping_overridden', 'order', v_id::text,
            format('ongkir manual %s, tarif sistem %s', v_fee, coalesce(v_quoted::text, 'tidak ada')));
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: catat pembayaran atau pelunasan (pos.checkout)
-- ---------------------------------------------------------------------------
create or replace function public.record_order_payment(
  p_idempotency_key uuid,
  p_order_id uuid,
  p_amount numeric,
  p_payment_method text,
  p_reference text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('pos.checkout');
  v_order public.orders%rowtype;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;
  if exists (select 1 from public.order_payments p where p.idempotency_key = p_idempotency_key) then
    return;
  end if;
  if v_order.status in ('cancelled', 'Retur') then
    raise exception 'pesanan sudah ditutup' using errcode = '22023';
  end if;
  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer', 'qris') then
    raise exception 'metode pembayaran tidak valid' using errcode = '22023';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > v_order.remaining_balance then
    raise exception 'jumlah harus di atas 0 dan tidak melebihi sisa tagihan' using errcode = '22023';
  end if;
  insert into public.order_payments (order_id, idempotency_key, payment_method, amount, payment_status, provider_reference, paid_at, created_by)
  values (p_order_id, p_idempotency_key, p_payment_method, p_amount, 'paid', nullif(btrim(p_reference), ''), now(), v_actor);
  perform public.order_refresh_payment(p_order_id);
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'order.payment_recorded', 'order', p_order_id::text, format('%s via %s', p_amount, p_payment_method));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: ubah status (orders.update_status)
-- ---------------------------------------------------------------------------
create or replace function public.set_order_status(p_order_id uuid, p_status text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.update_status');
  v_order public.orders%rowtype;
begin
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;
  if v_order.status = p_status then
    return;
  end if;
  if not coalesce(public.order_status_can_move(v_order.status, p_status), false) then
    raise exception 'status % tidak bisa diubah ke %', v_order.status, p_status using errcode = '22023';
  end if;
  if p_status in ('paid', 'completed') and v_order.remaining_balance > 0 then
    raise exception 'masih ada sisa tagihan Rp %; catat pelunasan dulu', v_order.remaining_balance using errcode = '22023';
  end if;
  update public.orders o set status = p_status where o.id = p_order_id;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'order.status_changed', 'order', p_order_id::text, format('%s -> %s', v_order.status, p_status));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: batalkan (orders.cancel) atau retur (orders.refund)
-- ---------------------------------------------------------------------------
create or replace function public.close_order(
  p_order_id uuid,
  p_status text,
  p_restore_stock boolean,
  p_refund boolean,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid;
  v_order public.orders%rowtype;
begin
  if p_status = 'cancelled' then
    v_actor := public.order_require_permission('orders.cancel');
  elsif p_status = 'Retur' then
    v_actor := public.order_require_permission('orders.refund');
  else
    raise exception 'status penutupan tidak valid' using errcode = '22023';
  end if;
  if p_restore_stock is null or p_refund is null then
    raise exception 'pilihan stok dan pengembalian uang wajib diisi' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;
  if (p_status = 'cancelled' and v_order.status not in ('quot/unpaid', 'pending', 'paid', 'Partial/Batch packed', 'packed'))
     or (p_status = 'Retur' and v_order.status not in ('shipped', 'completed')) then
    raise exception 'pesanan berstatus % tidak bisa diubah ke %', v_order.status, p_status using errcode = '22023';
  end if;

  update public.orders o set status = p_status, close_reason = btrim(p_reason) where o.id = p_order_id;
  if p_restore_stock then
    perform public.order_restore_stock(p_order_id);
  end if;
  if p_refund and v_order.paid_amount > 0 then
    perform public.order_require_permission('orders.refund');
    insert into public.order_payments (order_id, payment_method, amount, payment_status, paid_at, created_by)
    values (p_order_id, 'cash', v_order.paid_amount, 'refunded', now(), v_actor);
    perform public.order_refresh_payment(p_order_id);
  end if;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, case p_status when 'cancelled' then 'order.cancelled' else 'order.returned' end, 'order', p_order_id::text,
          format('%s, stok dikembalikan: %s, uang dikembalikan: %s, alasan: %s',
                 v_order.custom_order_id, p_restore_stock, p_refund, btrim(p_reason)));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: hapus permanen (orders.cancel; jika ada uang masuk juga orders.refund). Jejak tetap di audit.
-- ---------------------------------------------------------------------------
create or replace function public.delete_order(p_order_id uuid, p_restore_stock boolean, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.cancel');
  v_order public.orders%rowtype;
begin
  if p_restore_stock is null then
    raise exception 'pilihan stok wajib diisi' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;
  if v_order.paid_amount > 0 then
    perform public.order_require_permission('orders.refund');
  end if;
  if p_restore_stock then
    perform public.order_restore_stock(p_order_id);
  end if;
  delete from public.orders o where o.id = p_order_id;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'order.deleted', 'order', p_order_id::text,
          format('%s, status %s, total %s, dibayar %s, stok dikembalikan: %s, alasan: %s', v_order.custom_order_id,
                 v_order.status, v_order.total_amount, v_order.paid_amount, p_restore_stock, btrim(p_reason)));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC pendukung
-- ---------------------------------------------------------------------------
-- Set stok ke angka tertentu dari POS. Selisih dihitung di server agar tidak memakai stok basi.
create or replace function public.set_stock(p_product_id uuid, p_variant_id uuid, p_quantity integer, p_reason text)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old integer;
begin
  perform public.order_require_permission('inventory.adjust_stock');
  if p_quantity is null or p_quantity < 0 then
    raise exception 'stok tidak valid' using errcode = '22023';
  end if;
  select p.stock_quantity into v_old from public.products p where p.id = p_product_id for update;
  if p_variant_id is not null then
    select v.stock_quantity into v_old from public.product_variants v where v.id = p_variant_id and v.product_id = p_product_id;
  end if;
  if v_old = p_quantity then
    return v_old;
  end if;
  return public.adjust_stock(p_product_id, p_variant_id, p_quantity - coalesce(v_old, 0), p_reason);
end;
$$;

-- Tujuan yang punya tarif aktif untuk satu metode. Kasir tidak perlu izin shipping.view.
create or replace function public.shipping_destinations(p_method_id uuid)
returns table (dest_province_code text, dest_province_name text, dest_city_code text, dest_city_name text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.order_require_permission('pos.access');
  return query
    select distinct r.province_code, r.province_name, r.city_code, r.city_name
    from public.shipping_method_rates r
    where r.shipping_method_id = p_method_id and r.is_active
    order by 2, 4 nulls first;
end;
$$;

-- Jumlah pesanan per status. Security invoker: RLS orders.view tetap berlaku.
create or replace function public.order_status_counts(p_from timestamptz default null, p_to timestamptz default null)
returns table (status_name text, order_count bigint)
language sql
stable
set search_path = ''
as $$
  select o.status, count(*) from public.orders o
  where (p_from is null or o.created_at >= p_from) and (p_to is null or o.created_at < p_to)
  group by o.status
$$;

-- ---------------------------------------------------------------------------
-- Hak eksekusi. Supabase memberi EXECUTE ke anon/authenticated secara default, jadi cabut eksplisit.
-- ---------------------------------------------------------------------------
revoke all on function public.orders_log_status() from public, anon, authenticated;
revoke all on function public.order_require_permission(text) from public, anon, authenticated;
revoke all on function public.order_apply_stock(uuid, uuid, integer) from public, anon, authenticated;
revoke all on function public.order_restore_stock(uuid) from public, anon, authenticated;
revoke all on function public.order_refresh_payment(uuid) from public, anon, authenticated;
revoke all on function public.next_order_number(text) from public, anon, authenticated;
revoke all on function public.order_status_can_move(text, text) from public, anon, authenticated;

do $$
declare
  f text;
begin
  foreach f in array array[
    'pos_save_order(uuid,jsonb,numeric,text,text,numeric,numeric,numeric[],uuid,text,text,text,text,text,text,uuid,text,text,numeric,text,uuid,timestamptz,boolean)',
    'record_order_payment(uuid,uuid,numeric,text,text)',
    'set_order_status(uuid,text)',
    'close_order(uuid,text,boolean,boolean,text)',
    'delete_order(uuid,boolean,text)',
    'set_stock(uuid,uuid,integer,text)',
    'shipping_destinations(uuid)',
    'order_status_counts(timestamptz,timestamptz)'
  ] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
