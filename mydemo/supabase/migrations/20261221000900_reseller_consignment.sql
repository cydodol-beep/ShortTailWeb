-- =============================================================================
-- ShortTail.id — 20261221000900_reseller_consignment.sql
-- STATUS: DRAFT. Fase 8: reseller dan konsinyasi (blueprint 3.7, 3.11C, 5.7).
-- Prinsip:
--  * Reseller adalah pelanggan (customers.is_reseller). Tidak ada identitas kedua.
--  * Barang titipan memotong stok gudang saat batch dibuat. Retur mengembalikannya (kecuali barang rusak).
--  * Semua tulis lewat RPC. Server menghitung ulang; klien hanya mengirim total yang diharapkan.
--  * Urutan kunci: consignments -> products (urut id) -> penomoran. Jangan dibalik (deadlock).
-- Keputusan pemilik: setoran konsinyasi TANPA PPN; komisi persen dihitung dari HARGA ECERAN;
--  harga khusus hanya berlaku di konsinyasi, tidak di Kasir.
-- Tidak ada kolom JSON. Argumen jsonb hanya transport dan dipetakan ke kolom.
-- Idempotent. Jalankan setelah 0800.
-- Rollback: drop fungsi dan policy customers_reseller_select di file ini, lalu tabel consignment* dan
--  reseller_* (hanya jika belum ada data; stok titipan harus diretur dulu).
-- =============================================================================

create table if not exists public.reseller_registrations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 2 and 120),
  phone text not null check (phone ~ '^628[0-9]{8,11}$'),
  email text not null check (length(email) <= 200),
  address text check (length(address) <= 500),
  city text check (length(city) <= 100),
  province text check (length(province) <= 100),
  reseller_type text not null check (reseller_type in ('shorttail_brand', 'white_label')),
  business_name text check (length(business_name) <= 150),
  notes text check (length(notes) <= 1000),
  status text not null default 'new' check (status in ('new', 'approved', 'rejected')),
  customer_id uuid references public.customers(id) on delete set null,
  decided_by uuid references auth.users(id) on delete set null,
  decided_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists idx_reseller_registrations_created on public.reseller_registrations(created_at desc);
create index if not exists idx_reseller_registrations_customer on public.reseller_registrations(customer_id);
create unique index if not exists reseller_registrations_open_phone on public.reseller_registrations(phone) where status = 'new';
create index if not exists idx_customers_reseller on public.customers(name) where is_reseller;

-- Harga setor per pcs yang dibayar reseller ini ke toko.
create table if not exists public.reseller_special_prices (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete cascade,
  variant_id uuid references public.product_variants(id) on delete cascade,
  special_price numeric(12,2) not null check (special_price > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reseller_special_prices_unique unique nulls not distinct (customer_id, product_id, variant_id)
);
create index if not exists idx_reseller_special_prices_product on public.reseller_special_prices(product_id);
create index if not exists idx_reseller_special_prices_variant on public.reseller_special_prices(variant_id);

-- Tarif komisi per sumber penjualan. month null = berlaku setiap bulan.
-- Jumlah dan nilai komisi nyata disimpan per setoran di consignment_sale_commissions.
create table if not exists public.reseller_special_commissions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  month date check (month = date_trunc('month', month)::date),
  from_source text not null check (length(from_source) between 2 and 60),
  commission_type text not null check (commission_type in ('percent', 'amount')),
  commission_rate numeric(12,2) not null check (commission_rate > 0 and (commission_type = 'amount' or commission_rate <= 100)),
  created_at timestamptz not null default now(),
  constraint reseller_special_commissions_unique unique nulls not distinct (customer_id, month, from_source)
);

create table if not exists public.consignments (
  id uuid primary key default gen_random_uuid(),
  consignment_number text not null unique,
  customer_id uuid not null references public.customers(id) on delete restrict,
  reseller_name text not null,
  reseller_phone text,
  reseller_address text,
  reseller_city text,
  reseller_province text,
  default_discount_percentage numeric(5,2) not null default 0 check (default_discount_percentage >= 0 and default_discount_percentage < 100),
  consigned_date date not null,
  due_date date not null,
  status text not null default 'active' check (status in ('active', 'partial', 'completed')),
  payment_status text not null default 'pending' check (payment_status in ('paid', 'partial', 'pending')),
  total_quantity integer not null default 0,
  total_retail_amount numeric(14,2) not null default 0,
  total_net_amount numeric(14,2) not null default 0,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_consignments_created on public.consignments(created_at desc);
create index if not exists idx_consignments_customer on public.consignments(customer_id);
create index if not exists idx_consignments_status on public.consignments(status, due_date);

create table if not exists public.consignment_batches (
  id uuid primary key default gen_random_uuid(),
  consignment_id uuid not null references public.consignments(id) on delete cascade,
  idempotency_key uuid not null unique,
  batch_number integer not null check (batch_number > 0),
  batch_code text not null unique,
  batch_date date not null,
  due_date date not null,
  total_quantity integer not null default 0,
  total_retail_amount numeric(14,2) not null default 0,
  total_net_amount numeric(14,2) not null default 0,
  status text not null default 'active' check (status in ('active', 'partial', 'completed')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint consignment_batches_number_unique unique (consignment_id, batch_number),
  constraint consignment_batches_due check (due_date >= batch_date)
);

create table if not exists public.consignment_items (
  id uuid primary key default gen_random_uuid(),
  batch_id uuid not null references public.consignment_batches(id) on delete cascade,
  line_no integer not null,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  product_name_snapshot text not null,
  variant_name_snapshot text,
  sku_snapshot text,
  regular_price numeric(12,2) not null check (regular_price > 0),
  discount_percentage numeric(5,2) not null default 0,
  is_special_price boolean not null default false,
  settlement_price numeric(12,2) not null check (settlement_price > 0 and settlement_price <= regular_price),
  initial_quantity integer not null check (initial_quantity > 0),
  sold_quantity integer not null default 0 check (sold_quantity >= 0),
  returned_quantity integer not null default 0 check (returned_quantity >= 0),
  remaining_quantity integer generated always as (initial_quantity - sold_quantity - returned_quantity) stored,
  constraint consignment_items_balance check (sold_quantity + returned_quantity <= initial_quantity)
);
create index if not exists idx_consignment_items_batch on public.consignment_items(batch_id, line_no);
create index if not exists idx_consignment_items_product on public.consignment_items(product_id);
create index if not exists idx_consignment_items_variant on public.consignment_items(variant_id);

create table if not exists public.consignment_sales (
  id uuid primary key default gen_random_uuid(),
  consignment_id uuid not null references public.consignments(id) on delete cascade,
  idempotency_key uuid not null unique,
  receipt_number text not null unique,
  sale_date date not null,
  is_stock_balance_mode boolean not null default false,
  stock_balance_date date,
  total_retail_amount numeric(14,2) not null default 0,
  total_settlement_amount numeric(14,2) not null default 0,   -- sebelum komisi khusus
  total_reseller_profit numeric(14,2) not null default 0,     -- eceran - setor (belum termasuk komisi)
  total_special_commission numeric(14,2) not null default 0,
  total_net_payable_to_store numeric(14,2) not null default 0 check (total_net_payable_to_store >= 0),
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'qris')),
  paid_amount numeric(14,2) not null default 0,
  payment_status text not null default 'pending' check (payment_status in ('paid', 'partial', 'pending')),
  notes text,
  voided_at timestamptz,
  void_reason text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint consignment_sales_paid check (paid_amount >= 0 and paid_amount <= total_net_payable_to_store),
  constraint consignment_sales_net check (total_net_payable_to_store = total_settlement_amount - total_special_commission),
  constraint consignment_sales_profit check (total_reseller_profit = total_retail_amount - total_settlement_amount)
);
create index if not exists idx_consignment_sales_consignment on public.consignment_sales(consignment_id);
create index if not exists idx_consignment_sales_created on public.consignment_sales(created_at desc);

create table if not exists public.consignment_sale_items (
  id uuid primary key default gen_random_uuid(),
  consignment_sale_id uuid not null references public.consignment_sales(id) on delete cascade,
  consignment_item_id uuid not null references public.consignment_items(id) on delete cascade,
  line_no integer not null,
  opening_quantity integer not null,
  quantity_returned integer not null default 0 check (quantity_returned >= 0),
  quantity_sold integer not null default 0 check (quantity_sold >= 0),
  ending_quantity integer not null check (ending_quantity >= 0),
  regular_price numeric(12,2) not null,
  settlement_price numeric(12,2) not null,
  line_total numeric(14,2) not null,
  constraint consignment_sale_items_unique unique (consignment_sale_id, consignment_item_id),
  constraint consignment_sale_items_balance check (quantity_sold = opening_quantity - quantity_returned - ending_quantity),
  constraint consignment_sale_items_total check (line_total = settlement_price * quantity_sold)
);
create index if not exists idx_consignment_sale_items_item on public.consignment_sale_items(consignment_item_id);

create table if not exists public.consignment_sale_commissions (
  id uuid primary key default gen_random_uuid(),
  consignment_sale_id uuid not null references public.consignment_sales(id) on delete cascade,
  consignment_item_id uuid not null references public.consignment_items(id) on delete cascade,
  source_name text not null check (length(source_name) between 2 and 60),
  commission_type text not null check (commission_type in ('percent', 'amount')),
  commission_rate numeric(12,2) not null check (commission_rate > 0),
  quantity integer not null check (quantity > 0),
  commission_amount numeric(14,2) not null check (commission_amount >= 0)
);
create index if not exists idx_consignment_sale_commissions_sale on public.consignment_sale_commissions(consignment_sale_id);
create index if not exists idx_consignment_sale_commissions_item on public.consignment_sale_commissions(consignment_item_id);

create table if not exists public.consignment_payments (
  id uuid primary key default gen_random_uuid(),
  consignment_sale_id uuid not null references public.consignment_sales(id) on delete cascade,
  idempotency_key uuid unique,
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'qris')),
  amount numeric(14,2) not null check (amount > 0),
  payment_status text not null default 'paid' check (payment_status in ('paid', 'refunded')),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default clock_timestamp()
);
create index if not exists idx_consignment_payments_sale on public.consignment_payments(consignment_sale_id, created_at);

create table if not exists public.consignment_returns (
  id uuid primary key default gen_random_uuid(),
  consignment_id uuid not null references public.consignments(id) on delete cascade,
  consignment_sale_id uuid references public.consignment_sales(id) on delete cascade, -- retur yang dicatat bersama setoran
  idempotency_key uuid unique,
  return_number text not null unique,
  return_date date not null,
  is_restocked boolean not null default true, -- false = barang rusak, tidak kembali ke stok jual
  reason text,
  voided_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
create index if not exists idx_consignment_returns_consignment on public.consignment_returns(consignment_id);
create index if not exists idx_consignment_returns_sale on public.consignment_returns(consignment_sale_id);

create table if not exists public.consignment_return_items (
  id uuid primary key default gen_random_uuid(),
  consignment_return_id uuid not null references public.consignment_returns(id) on delete cascade,
  consignment_item_id uuid not null references public.consignment_items(id) on delete cascade,
  quantity integer not null check (quantity > 0),
  constraint consignment_return_items_unique unique (consignment_return_id, consignment_item_id)
);
create index if not exists idx_consignment_return_items_item on public.consignment_return_items(consignment_item_id);

drop trigger if exists trg_consignments_touch on public.consignments;
create trigger trg_consignments_touch before update on public.consignments
  for each row execute function public.touch_updated_at();
drop trigger if exists trg_reseller_special_prices_touch on public.reseller_special_prices;
create trigger trg_reseller_special_prices_touch before update on public.reseller_special_prices
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS: baca dengan resellers.view (atau consignment.settle). Tidak ada tulis langsung.
-- ---------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['reseller_registrations', 'reseller_special_prices', 'reseller_special_commissions',
    'consignments', 'consignment_batches', 'consignment_items', 'consignment_sales', 'consignment_sale_items',
    'consignment_sale_commissions', 'consignment_payments', 'consignment_returns', 'consignment_return_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_admin_select', t);
    execute format('create policy %I on public.%I for select to authenticated using ((select public.has_admin_permission(''resellers.view'')))',
                   t || '_admin_select', t);
  end loop;
end $$;

-- Pengelola reseller hanya melihat pelanggan yang memang reseller.
drop policy if exists customers_reseller_select on public.customers;
create policy customers_reseller_select on public.customers
  for select to authenticated using (is_reseller and (select public.has_admin_permission('resellers.view')));

-- ---------------------------------------------------------------------------
-- Fungsi internal
-- ---------------------------------------------------------------------------
create or replace function public.consignment_audit(p_actor uuid, p_action text, p_entity text, p_id uuid, p_details text)
returns void language sql security definer set search_path = '' as $$
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (p_actor, p_action, p_entity, p_id::text, p_details)
$$;

-- Kunci kontrak, lalu semua produknya, dalam urutan tetap.
create or replace function public.consignment_lock(p_consignment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.consignments c where c.id = p_consignment_id for update;
  if not found then
    raise exception 'konsinyasi tidak ditemukan' using errcode = '22023';
  end if;
  perform 1 from public.products p
   where p.id in (select i.product_id from public.consignment_items i
                  join public.consignment_batches b on b.id = i.batch_id where b.consignment_id = p_consignment_id)
   order by p.id for update;
end;
$$;

-- Hitung ulang total, status, dan status bayar kontrak dari baris anaknya.
create or replace function public.consignment_refresh(p_consignment_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.consignment_batches b
     set total_quantity = x.qty, total_retail_amount = x.retail, total_net_amount = x.net,
         status = case when x.remaining = 0 then 'completed' when x.remaining < x.qty then 'partial' else 'active' end
    from (select i.batch_id, sum(i.initial_quantity)::integer qty, sum(i.regular_price * i.initial_quantity) retail,
                 sum(i.settlement_price * i.initial_quantity) net, sum(i.remaining_quantity) remaining
          from public.consignment_items i group by i.batch_id) x
   where x.batch_id = b.id and b.consignment_id = p_consignment_id;

  update public.consignments c
     set total_quantity = b.qty, total_retail_amount = b.retail, total_net_amount = b.net, due_date = b.due,
         payment_status = case when s.n = 0 or s.paid = 0 and s.due > 0 then 'pending' when s.paid >= s.due then 'paid' else 'partial' end,
         -- Selesai = barang habis DAN semua setoran lunas.
         status = case when b.done and s.paid >= s.due then 'completed' when b.untouched then 'active' else 'partial' end
    from (select sum(x.total_quantity)::integer qty, sum(x.total_retail_amount) retail, sum(x.total_net_amount) net,
                 max(x.due_date) due, bool_and(x.status = 'completed') done, bool_and(x.status = 'active') untouched
          from public.consignment_batches x where x.consignment_id = p_consignment_id) b,
         (select count(*) n, coalesce(sum(y.paid_amount), 0) paid, coalesce(sum(y.total_net_payable_to_store), 0) due
          from public.consignment_sales y where y.consignment_id = p_consignment_id and y.voided_at is null) s
   where c.id = p_consignment_id;
end;
$$;

-- Catat retur. Pemanggil sudah mengunci kontrak dan produk. p_items: [{item_id, quantity}]
create or replace function public.consignment_apply_return(
  p_consignment_id uuid, p_sale_id uuid, p_key uuid, p_items jsonb, p_date date, p_restock boolean, p_reason text, p_actor uuid
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_id uuid;
  r record;
  v_item public.consignment_items%rowtype;
begin
  insert into public.consignment_returns (consignment_id, consignment_sale_id, idempotency_key, return_number, return_date, is_restocked, reason, created_by)
  values (p_consignment_id, p_sale_id, p_key, public.next_order_number('rtr'), p_date, coalesce(p_restock, true), left(nullif(btrim(p_reason), ''), 300), p_actor)
  returning id into v_id;
  for r in select (e ->> 'item_id')::uuid as item_id, (e ->> 'quantity')::integer as qty from jsonb_array_elements(p_items) e loop
    if r.qty is null or r.qty < 1 then
      raise exception 'jumlah retur tidak valid' using errcode = '22023';
    end if;
    select i.* into v_item from public.consignment_items i join public.consignment_batches b on b.id = i.batch_id
     where i.id = r.item_id and b.consignment_id = p_consignment_id;
    if not found then
      raise exception 'barang bukan bagian dari konsinyasi ini' using errcode = '22023';
    end if;
    if r.qty > v_item.remaining_quantity then
      raise exception 'retur % melebihi sisa titipan (%)', v_item.product_name_snapshot, v_item.remaining_quantity using errcode = '23514';
    end if;
    insert into public.consignment_return_items (consignment_return_id, consignment_item_id, quantity) values (v_id, r.item_id, r.qty);
    update public.consignment_items set returned_quantity = returned_quantity + r.qty where id = r.item_id;
    if coalesce(p_restock, true) then
      perform public.order_apply_stock(v_item.product_id, v_item.variant_id, r.qty);
    end if;
  end loop;
  return v_id;
end;
$$;

create or replace function public.consignment_undo_return(p_return_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare
  r record;
begin
  for r in
    select i.id, i.product_id, i.variant_id, ri.quantity, h.is_restocked
    from public.consignment_return_items ri
    join public.consignment_returns h on h.id = ri.consignment_return_id
    join public.consignment_items i on i.id = ri.consignment_item_id
    where ri.consignment_return_id = p_return_id and h.voided_at is null
  loop
    update public.consignment_items set returned_quantity = returned_quantity - r.quantity where id = r.id;
    if r.is_restocked then
      perform public.order_apply_stock(r.product_id, r.variant_id, -r.quantity);
    end if;
  end loop;
  update public.consignment_returns set voided_at = now() where id = p_return_id and voided_at is null;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: pendaftaran reseller (publik) dan keputusannya
-- ---------------------------------------------------------------------------
create or replace function public.submit_reseller_registration(
  p_name text, p_phone text, p_email text, p_reseller_type text,
  p_business_name text default null, p_address text default null, p_city text default null, p_province text default null, p_notes text default null
)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_phone text := public.normalize_phone_id(p_phone);
begin
  if length(btrim(coalesce(p_name, ''))) < 2 then
    raise exception 'nama wajib diisi' using errcode = '22023';
  end if;
  if v_phone is null then
    raise exception 'nomor WhatsApp tidak valid' using errcode = '22023';
  end if;
  if coalesce(btrim(p_email), '') !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    raise exception 'email tidak valid' using errcode = '22023';
  end if;
  if coalesce(p_reseller_type, '') not in ('shorttail_brand', 'white_label') then
    raise exception 'jenis reseller tidak valid' using errcode = '22023';
  end if;
  -- Pembatas spam untuk endpoint publik.
  if (select count(*) from public.reseller_registrations r where r.created_at > now() - interval '1 hour') >= 30 then
    raise exception 'pendaftaran sedang ramai; coba lagi nanti atau hubungi admin lewat WhatsApp' using errcode = '53400';
  end if;
  -- Nomor yang masih menunggu keputusan tidak dicatat dua kali, dan jawabannya tetap sama.
  insert into public.reseller_registrations (name, phone, email, reseller_type, business_name, address, city, province, notes)
  values (btrim(p_name), v_phone, lower(btrim(p_email)), p_reseller_type, nullif(btrim(p_business_name), ''), nullif(btrim(p_address), ''),
          nullif(btrim(p_city), ''), nullif(btrim(p_province), ''), nullif(btrim(p_notes), ''))
  on conflict (phone) where status = 'new' do nothing;
end;
$$;

-- Pelanggan dengan nomor yang sama, untuk dipilih admin. Tidak ada penggabungan otomatis.
create or replace function public.reseller_registration_matches(p_id uuid)
returns table (customer_id uuid, customer_name text) language plpgsql stable security definer set search_path = '' as $$
begin
  perform public.order_require_permission('resellers.manage');
  return query select c.id, c.name from public.customers c join public.reseller_registrations r on r.phone = c.phone_normalized
               where r.id = p_id order by c.created_at;
end;
$$;

create or replace function public.decide_reseller_registration(p_id uuid, p_approve boolean, p_customer_id uuid default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_reg public.reseller_registrations%rowtype;
  v_customer uuid := p_customer_id;
begin
  select * into v_reg from public.reseller_registrations r where r.id = p_id for update;
  if not found or v_reg.status <> 'new' or p_approve is null then
    raise exception 'pendaftaran ini sudah diputuskan' using errcode = '22023';
  end if;
  if not p_approve then
    v_customer := null;
  elsif v_customer is null then
    if exists (select 1 from public.customers c where c.phone_normalized = v_reg.phone) then
      raise exception 'nomor ini sudah dipakai pelanggan lain; pilih pelanggannya' using errcode = '22023';
    end if;
    insert into public.customers (name, phone, address, city, province, is_reseller)
    values (v_reg.name, v_reg.phone, v_reg.address, v_reg.city, v_reg.province, true) returning id into v_customer;
  else
    update public.customers c set is_reseller = true where c.id = v_customer and c.phone_normalized = v_reg.phone;
    if not found then
      raise exception 'nomor pelanggan tidak sama dengan nomor pendaftar' using errcode = '22023';
    end if;
  end if;
  update public.reseller_registrations set status = case when p_approve then 'approved' else 'rejected' end,
    customer_id = v_customer, decided_by = v_actor, decided_at = now() where id = p_id;
  perform public.consignment_audit(v_actor, case when p_approve then 'reseller.approved' else 'reseller.rejected' end, 'reseller_registration', p_id, v_reg.name);
  return v_customer;
end;
$$;

create or replace function public.set_reseller_status(p_customer_id uuid, p_is_reseller boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
begin
  if not p_is_reseller and exists (select 1 from public.consignments c where c.customer_id = p_customer_id and c.status <> 'completed') then
    raise exception 'reseller masih punya konsinyasi yang belum selesai' using errcode = '22023';
  end if;
  update public.customers set is_reseller = p_is_reseller where id = p_customer_id;
  if not found then
    raise exception 'pelanggan tidak ditemukan' using errcode = '22023';
  end if;
  perform public.consignment_audit(v_actor, 'reseller.status_changed', 'customer', p_customer_id, case when p_is_reseller then 'aktif' else 'nonaktif' end);
end;
$$;

-- p_price null = hapus harga khusus.
create or replace function public.set_reseller_special_price(p_customer_id uuid, p_product_id uuid, p_variant_id uuid, p_price numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_regular numeric;
begin
  if p_price is null then
    delete from public.reseller_special_prices s
     where s.customer_id = p_customer_id and s.product_id = p_product_id and s.variant_id is not distinct from p_variant_id;
  else
    if not exists (select 1 from public.customers c where c.id = p_customer_id and c.is_reseller) then
      raise exception 'pelanggan ini bukan reseller' using errcode = '22023';
    end if;
    select p.base_price + coalesce(v.price_adjustment, 0) into v_regular
    from public.products p left join public.product_variants v on v.id = p_variant_id and v.product_id = p.id
    where p.id = p_product_id and p.has_variants = (v.id is not null) and (p_variant_id is null or v.id is not null);
    if v_regular is null then
      raise exception 'produk atau varian tidak cocok' using errcode = '22023';
    end if;
    if round(p_price) <= 0 or round(p_price) > v_regular then
      raise exception 'harga khusus harus di atas 0 dan tidak melebihi harga eceran (Rp %)', v_regular using errcode = '22023';
    end if;
    insert into public.reseller_special_prices (customer_id, product_id, variant_id, special_price)
    values (p_customer_id, p_product_id, p_variant_id, round(p_price))
    on conflict on constraint reseller_special_prices_unique do update set special_price = excluded.special_price;
  end if;
  perform public.consignment_audit(v_actor, 'reseller.special_price', 'customer', p_customer_id,
    format('produk %s, varian %s, harga %s', p_product_id, coalesce(p_variant_id::text, '-'), coalesce(round(p_price)::text, 'dihapus')));
end;
$$;

-- p_rate null = hapus tarif komisi.
create or replace function public.set_reseller_commission(p_customer_id uuid, p_month date, p_from_source text, p_commission_type text, p_rate numeric)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_month date := date_trunc('month', p_month)::date;
  v_source text := btrim(coalesce(p_from_source, ''));
begin
  if p_rate is null then
    delete from public.reseller_special_commissions s
     where s.customer_id = p_customer_id and s.month is not distinct from v_month and s.from_source = v_source;
  else
    if not exists (select 1 from public.customers c where c.id = p_customer_id and c.is_reseller) then
      raise exception 'pelanggan ini bukan reseller' using errcode = '22023';
    end if;
    if length(v_source) < 2 or coalesce(p_commission_type, '') not in ('percent', 'amount') or p_rate <= 0 or (p_commission_type = 'percent' and p_rate > 100) then
      raise exception 'tarif komisi tidak valid' using errcode = '22023';
    end if;
    insert into public.reseller_special_commissions (customer_id, month, from_source, commission_type, commission_rate)
    values (p_customer_id, v_month, v_source, p_commission_type, p_rate)
    on conflict on constraint reseller_special_commissions_unique
      do update set commission_type = excluded.commission_type, commission_rate = excluded.commission_rate;
  end if;
  perform public.consignment_audit(v_actor, 'reseller.commission', 'customer', p_customer_id,
    format('%s %s: %s %s', v_source, coalesce(to_char(v_month, 'YYYY-MM'), 'setiap bulan'), p_commission_type, coalesce(p_rate::text, 'dihapus')));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: kontrak baru (p_consignment_id null) atau batch tambahan. Stok langsung dipotong.
-- p_items: [{product_id, variant_id, quantity, discount_percentage}]
--   discount_percentage diisi = diskon manual; kosong = harga khusus reseller, lalu diskon kontrak.
-- ---------------------------------------------------------------------------
create or replace function public.save_consignment_batch(
  p_idempotency_key uuid,
  p_items jsonb,
  p_expected_net numeric,
  p_batch_date date,
  p_due_date date,
  p_consignment_id uuid default null,
  p_customer_id uuid default null,
  p_default_discount numeric default 0,
  p_notes text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_today date := (now() at time zone 'Asia/Jakarta')::date;
  v_c public.consignments%rowtype;
  v_customer public.customers%rowtype;
  v_batch uuid;
  v_no integer;
  v_product public.products%rowtype;
  v_variant public.product_variants%rowtype;
  r record;
  v_qty integer;
  v_regular numeric;
  v_disc numeric;
  v_special numeric;
  v_settle numeric;
  v_net numeric := 0;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select b.consignment_id into v_c.id from public.consignment_batches b where b.idempotency_key = p_idempotency_key;
  if found then
    return v_c.id;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 or jsonb_array_length(p_items) > 200 then
    raise exception 'barang titipan harus 1 sampai 200 baris' using errcode = '22023';
  end if;
  if p_batch_date is null or p_due_date is null or p_batch_date > v_today or p_due_date < p_batch_date then
    raise exception 'tanggal titip tidak boleh di masa depan, dan jatuh tempo tidak boleh sebelum tanggal titip' using errcode = '22023';
  end if;

  if p_consignment_id is null then
    select * into v_customer from public.customers c where c.id = p_customer_id for share;
    if not found or not v_customer.is_reseller then
      raise exception 'pilih pelanggan yang berstatus reseller' using errcode = '22023';
    end if;
    if p_default_discount is null or p_default_discount < 0 or p_default_discount >= 100 then
      raise exception 'diskon kontrak harus 0 sampai di bawah 100 persen' using errcode = '22023';
    end if;
  else
    select * into v_c from public.consignments c where c.id = p_consignment_id for update;
    if not found then
      raise exception 'konsinyasi tidak ditemukan' using errcode = '22023';
    end if;
    if p_batch_date < v_c.consigned_date then
      raise exception 'tanggal batch tidak boleh sebelum tanggal kontrak' using errcode = '22023';
    end if;
  end if;

  perform 1 from public.products p where p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e) order by p.id for update;

  if p_consignment_id is null then
    insert into public.consignments (consignment_number, customer_id, reseller_name, reseller_phone, reseller_address, reseller_city,
      reseller_province, default_discount_percentage, consigned_date, due_date, notes, created_by)
    values (public.next_order_number('ksg'), v_customer.id, v_customer.name, v_customer.phone, v_customer.address, v_customer.city,
      v_customer.province, round(p_default_discount, 2), p_batch_date, p_due_date, left(nullif(btrim(p_notes), ''), 1000), v_actor)
    returning * into v_c;
  end if;
  select coalesce(max(b.batch_number), 0) + 1 into v_no from public.consignment_batches b where b.consignment_id = v_c.id;
  insert into public.consignment_batches (consignment_id, idempotency_key, batch_number, batch_code, batch_date, due_date, created_by)
  values (v_c.id, p_idempotency_key, v_no, v_c.consignment_number || '-B' || v_no, p_batch_date, p_due_date, v_actor)
  returning id into v_batch;

  for r in select e.value as item, e.ordinality as line_no from jsonb_array_elements(p_items) with ordinality e loop
    v_qty := (r.item ->> 'quantity')::integer;
    if v_qty is null or v_qty < 1 or v_qty > 100000 then
      raise exception 'jumlah tidak valid pada baris %', r.line_no using errcode = '22023';
    end if;
    select * into v_product from public.products p where p.id = (r.item ->> 'product_id')::uuid;
    if not found or not v_product.is_active then
      raise exception 'produk pada baris % tidak ada atau tidak aktif', r.line_no using errcode = '22023';
    end if;
    v_variant := null;
    if (r.item ->> 'variant_id') is not null then
      select * into v_variant from public.product_variants v where v.id = (r.item ->> 'variant_id')::uuid and v.product_id = v_product.id and v.is_active;
    end if;
    if v_product.has_variants <> (v_variant.id is not null) or ((r.item ->> 'variant_id') is not null and v_variant.id is null) then
      raise exception 'pilihan varian tidak sesuai untuk %', v_product.name using errcode = '22023';
    end if;
    v_regular := v_product.base_price + coalesce(v_variant.price_adjustment, 0);
    if v_regular <= 0 then
      raise exception 'harga % harus di atas 0', v_product.name using errcode = '22023';
    end if;

    v_disc := round((r.item ->> 'discount_percentage')::numeric, 2);
    v_special := null;
    if v_disc is null then
      select least(s.special_price, v_regular) into v_special from public.reseller_special_prices s
       where s.customer_id = v_c.customer_id and s.product_id = v_product.id and s.variant_id is not distinct from v_variant.id;
      v_disc := v_c.default_discount_percentage;
    end if;
    if v_disc < 0 or v_disc >= 100 then
      raise exception 'diskon pada baris % harus 0 sampai di bawah 100 persen', r.line_no using errcode = '22023';
    end if;
    v_settle := coalesce(v_special, v_regular - round(v_regular * v_disc / 100));
    if v_special is not null then
      v_disc := round((v_regular - v_special) * 100 / v_regular, 2);
    end if;
    insert into public.consignment_items (batch_id, line_no, product_id, variant_id, product_name_snapshot, variant_name_snapshot, sku_snapshot,
      regular_price, discount_percentage, is_special_price, settlement_price, initial_quantity)
    values (v_batch, r.line_no, v_product.id, v_variant.id, v_product.name, v_variant.variant_name, coalesce(v_variant.sku, v_product.sku),
      v_regular, v_disc, v_special is not null, v_settle, v_qty);
    v_net := v_net + v_settle * v_qty;
  end loop;
  if p_expected_net is null or abs(p_expected_net - v_net) >= 1 then
    raise exception 'nilai titipan berubah menjadi Rp %. Muat ulang harga, lalu coba lagi', v_net using errcode = '40001';
  end if;

  for r in select i.product_id, i.variant_id, sum(i.initial_quantity)::integer as qty from public.consignment_items i
           where i.batch_id = v_batch group by i.product_id, i.variant_id order by i.product_id, i.variant_id loop
    perform public.order_apply_stock(r.product_id, r.variant_id, -r.qty);
  end loop;
  perform public.consignment_refresh(v_c.id);
  perform public.consignment_audit(v_actor, case when p_consignment_id is null then 'consignment.created' else 'consignment.batch_added' end,
    'consignment', v_c.id, format('batch %s, nilai setor %s', v_no, v_net));
  return v_c.id;
end;
$$;

create or replace function public.set_consignment_due_date(p_batch_id uuid, p_due_date date)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_cid uuid;
  v_old date;
begin
  select b.consignment_id into v_cid from public.consignment_batches b where b.id = p_batch_id;
  if v_cid is null or p_due_date is null then
    raise exception 'batch atau tanggal tidak valid' using errcode = '22023';
  end if;
  perform 1 from public.consignments c where c.id = v_cid for update;
  select b.due_date into v_old from public.consignment_batches b where b.id = p_batch_id;
  update public.consignment_batches set due_date = p_due_date where id = p_batch_id;
  perform public.consignment_refresh(v_cid);
  perform public.consignment_audit(v_actor, 'consignment.due_date', 'consignment', v_cid, format('jatuh tempo %s menjadi %s', v_old, p_due_date));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: retur tanpa setoran
-- ---------------------------------------------------------------------------
create or replace function public.record_consignment_return(
  p_idempotency_key uuid, p_consignment_id uuid, p_items jsonb, p_return_date date, p_restock boolean default true, p_reason text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_id uuid;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select h.id into v_id from public.consignment_returns h where h.idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'pilih barang yang diretur' using errcode = '22023';
  end if;
  perform public.consignment_lock(p_consignment_id);
  if p_return_date is null or p_return_date > (now() at time zone 'Asia/Jakarta')::date
     or p_return_date < (select c.consigned_date from public.consignments c where c.id = p_consignment_id) then
    raise exception 'tanggal retur tidak valid' using errcode = '22023';
  end if;
  v_id := public.consignment_apply_return(p_consignment_id, null, p_idempotency_key, p_items, p_return_date, p_restock, p_reason, v_actor);
  perform public.consignment_refresh(p_consignment_id);
  perform public.consignment_audit(v_actor, 'consignment.returned', 'consignment', p_consignment_id,
    format('retur %s, masuk stok %s', (select h.return_number from public.consignment_returns h where h.id = v_id), coalesce(p_restock, true)));
  return v_id;
end;
$$;

create or replace function public.void_consignment_return(p_return_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('resellers.manage');
  v_cid uuid;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  select h.consignment_id into v_cid from public.consignment_returns h where h.id = p_return_id;
  if v_cid is null then
    raise exception 'retur tidak ditemukan' using errcode = '22023';
  end if;
  perform public.consignment_lock(v_cid);
  if exists (select 1 from public.consignment_returns h where h.id = p_return_id and (h.voided_at is not null or h.consignment_sale_id is not null)) then
    raise exception 'retur sudah dibatalkan, atau harus dibatalkan lewat setorannya' using errcode = '22023';
  end if;
  perform public.consignment_undo_return(p_return_id);
  perform public.consignment_refresh(v_cid);
  perform public.consignment_audit(v_actor, 'consignment.return_voided', 'consignment', v_cid, btrim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: penjualan dan setoran (consignment.settle)
-- p_items: [{item_id, opening, returned, sold}] atau, pada Stock Balance Mode, [{item_id, opening, returned, ending}]
--   opening = sisa yang dilihat admin; ditolak jika sudah berubah. Terjual = awal - retur - akhir.
-- p_commissions: [{item_id, source_name, commission_type, commission_rate, quantity}]
--   persen dihitung dari harga eceran; rupiah dihitung per pcs.
-- ---------------------------------------------------------------------------
create or replace function public.record_consignment_sale(
  p_idempotency_key uuid,
  p_consignment_id uuid,
  p_items jsonb,
  p_expected_total numeric,
  p_sale_date date,
  p_payment_method text,
  p_paid_amount numeric default 0,
  p_stock_mode boolean default false,
  p_commissions jsonb default '[]',
  p_restock boolean default true,
  p_notes text default null
)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('consignment.settle');
  v_id uuid;
  r record;
  v_item public.consignment_items%rowtype;
  v_sold integer;
  v_returned integer;
  v_returns jsonb := '[]';
  v_retail numeric := 0;
  v_settle numeric := 0;
  v_comm numeric := 0;
  v_amount numeric;
  v_paid numeric := round(coalesce(p_paid_amount, 0));
  v_net numeric;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(p_idempotency_key::text, 0));
  select s.id into v_id from public.consignment_sales s where s.idempotency_key = p_idempotency_key;
  if found then
    return v_id;
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0
     or jsonb_typeof(coalesce(p_commissions, '[]')) <> 'array' then
    raise exception 'isi barang yang terjual' using errcode = '22023';
  end if;
  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer', 'qris') then
    raise exception 'metode pembayaran tidak valid' using errcode = '22023';
  end if;
  perform public.consignment_lock(p_consignment_id);
  if p_sale_date is null or p_sale_date > (now() at time zone 'Asia/Jakarta')::date
     or p_sale_date < (select c.consigned_date from public.consignments c where c.id = p_consignment_id) then
    raise exception 'tanggal penjualan tidak valid' using errcode = '22023';
  end if;

  insert into public.consignment_sales (consignment_id, idempotency_key, receipt_number, sale_date, is_stock_balance_mode, stock_balance_date, payment_method, notes, created_by)
  values (p_consignment_id, p_idempotency_key, public.next_order_number('set'), p_sale_date, coalesce(p_stock_mode, false),
          case when p_stock_mode then p_sale_date end, p_payment_method, left(nullif(btrim(p_notes), ''), 1000), v_actor)
  returning id into v_id;

  for r in select (e.value ->> 'item_id')::uuid as item_id, (e.value ->> 'opening')::integer as opening, coalesce((e.value ->> 'returned')::integer, 0) as returned,
                  (e.value ->> 'sold')::integer as sold, (e.value ->> 'ending')::integer as ending, e.ordinality as line_no
           from jsonb_array_elements(p_items) with ordinality e loop
    select i.* into v_item from public.consignment_items i join public.consignment_batches b on b.id = i.batch_id
     where i.id = r.item_id and b.consignment_id = p_consignment_id;
    if not found then
      raise exception 'barang bukan bagian dari konsinyasi ini' using errcode = '22023';
    end if;
    if r.opening is distinct from v_item.remaining_quantity then
      raise exception 'sisa titipan % sudah berubah menjadi %; muat ulang dulu', v_item.product_name_snapshot, v_item.remaining_quantity using errcode = '40001';
    end if;
    v_returned := r.returned;
    v_sold := case when p_stock_mode then r.opening - v_returned - r.ending else r.sold end;
    if v_sold is null or v_sold < 0 or v_returned < 0 or (p_stock_mode and r.ending < 0) or v_sold + v_returned > r.opening then
      raise exception 'jumlah % tidak cocok dengan sisa titipan (%)', v_item.product_name_snapshot, r.opening using errcode = '23514';
    end if;
    insert into public.consignment_sale_items (consignment_sale_id, consignment_item_id, line_no, opening_quantity, quantity_returned, quantity_sold,
      ending_quantity, regular_price, settlement_price, line_total)
    values (v_id, v_item.id, r.line_no, r.opening, v_returned, v_sold, r.opening - v_returned - v_sold, v_item.regular_price, v_item.settlement_price,
      v_item.settlement_price * v_sold);
    update public.consignment_items set sold_quantity = sold_quantity + v_sold where id = v_item.id;
    if v_returned > 0 then
      v_returns := v_returns || jsonb_build_object('item_id', v_item.id, 'quantity', v_returned);
    end if;
    v_retail := v_retail + v_item.regular_price * v_sold;
    v_settle := v_settle + v_item.settlement_price * v_sold;
  end loop;
  if v_settle = 0 then
    raise exception 'tidak ada barang terjual; gunakan menu retur jika hanya retur' using errcode = '22023';
  end if;
  if jsonb_array_length(v_returns) > 0 then
    perform public.consignment_apply_return(p_consignment_id, v_id, null, v_returns, p_sale_date, p_restock, 'Dicatat bersama setoran', v_actor);
  end if;

  for r in select (e ->> 'item_id')::uuid as item_id, btrim(coalesce(e ->> 'source_name', '')) as source_name, e ->> 'commission_type' as ctype,
                  round((e ->> 'commission_rate')::numeric, 2) as rate, (e ->> 'quantity')::integer as qty
           from jsonb_array_elements(coalesce(p_commissions, '[]')) e loop
    if length(r.source_name) not between 2 and 60 or coalesce(r.ctype, '') not in ('percent', 'amount') or r.rate is null or r.rate <= 0
       or (r.ctype = 'percent' and r.rate > 100) or r.qty is null or r.qty < 1 then
      raise exception 'komisi tidak valid' using errcode = '22023';
    end if;
    select case r.ctype when 'percent' then round(i.regular_price * r.qty * r.rate / 100) else round(r.rate * r.qty) end
      into v_amount from public.consignment_sale_items i where i.consignment_sale_id = v_id and i.consignment_item_id = r.item_id;
    if v_amount is null then
      raise exception 'komisi untuk barang yang tidak terjual' using errcode = '22023';
    end if;
    insert into public.consignment_sale_commissions (consignment_sale_id, consignment_item_id, source_name, commission_type, commission_rate, quantity, commission_amount)
    values (v_id, r.item_id, r.source_name, r.ctype, r.rate, r.qty, v_amount);
    v_comm := v_comm + v_amount;
  end loop;
  -- Per barang: jumlah pcs dan nilai komisi tidak boleh melebihi yang terjual.
  if exists (select 1 from public.consignment_sale_items i
             join (select c.consignment_item_id, sum(c.quantity) q, sum(c.commission_amount) a from public.consignment_sale_commissions c
                   where c.consignment_sale_id = v_id group by c.consignment_item_id) c on c.consignment_item_id = i.consignment_item_id
             where i.consignment_sale_id = v_id and (c.q > i.quantity_sold or c.a > i.line_total)) then
    raise exception 'komisi melebihi jumlah terjual atau nilai setor barangnya' using errcode = '23514';
  end if;

  v_net := v_settle - v_comm;
  if p_expected_total is null or abs(p_expected_total - v_net) >= 1 then
    raise exception 'total setoran berubah menjadi Rp %. Periksa lagi, lalu coba lagi', v_net using errcode = '40001';
  end if;
  if v_paid < 0 or v_paid > v_net then
    raise exception 'uang diterima harus 0 sampai total setoran' using errcode = '22023';
  end if;
  if p_payment_method = 'qris' and not public.is_qris_eligible(v_net) then
    raise exception 'QRIS tidak berlaku untuk total ini' using errcode = '22023';
  end if;
  if v_paid > 0 then
    insert into public.consignment_payments (consignment_sale_id, payment_method, amount, created_by) values (v_id, p_payment_method, v_paid, v_actor);
  end if;
  update public.consignment_sales set total_retail_amount = v_retail, total_settlement_amount = v_settle, total_reseller_profit = v_retail - v_settle,
    total_special_commission = v_comm, total_net_payable_to_store = v_net, paid_amount = v_paid,
    payment_status = case when v_paid >= v_net then 'paid' when v_paid > 0 then 'partial' else 'pending' end
  where id = v_id;
  perform public.consignment_refresh(p_consignment_id);
  perform public.consignment_audit(v_actor, 'consignment.settled', 'consignment_sale', v_id, format('setoran %s, komisi %s, diterima %s', v_net, v_comm, v_paid));
  return v_id;
end;
$$;

create or replace function public.record_consignment_payment(p_idempotency_key uuid, p_sale_id uuid, p_amount numeric, p_payment_method text)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('consignment.settle');
  v_sale public.consignment_sales%rowtype;
  v_amount numeric := round(p_amount);
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  select * into v_sale from public.consignment_sales s where s.id = p_sale_id;
  perform 1 from public.consignments c where c.id = v_sale.consignment_id for update;
  select * into v_sale from public.consignment_sales s where s.id = p_sale_id for update;
  if not found or v_sale.voided_at is not null then
    raise exception 'setoran tidak ditemukan atau sudah dibatalkan' using errcode = '22023';
  end if;
  if exists (select 1 from public.consignment_payments p where p.idempotency_key = p_idempotency_key) then
    return;
  end if;
  if coalesce(p_payment_method, '') not in ('cash', 'bank_transfer', 'qris') then
    raise exception 'metode pembayaran tidak valid' using errcode = '22023';
  end if;
  if v_amount is null or v_amount <= 0 or v_amount > v_sale.total_net_payable_to_store - v_sale.paid_amount then
    raise exception 'jumlah bayar harus di atas 0 dan tidak melebihi sisa Rp %', v_sale.total_net_payable_to_store - v_sale.paid_amount using errcode = '22023';
  end if;
  insert into public.consignment_payments (consignment_sale_id, idempotency_key, payment_method, amount, created_by)
  values (p_sale_id, p_idempotency_key, p_payment_method, v_amount, v_actor);
  update public.consignment_sales set paid_amount = paid_amount + v_amount,
    payment_status = case when paid_amount + v_amount >= total_net_payable_to_store then 'paid' else 'partial' end where id = p_sale_id;
  perform public.consignment_refresh(v_sale.consignment_id);
  perform public.consignment_audit(v_actor, 'consignment.payment', 'consignment_sale', p_sale_id, format('%s lewat %s', v_amount, p_payment_method));
end;
$$;

-- Batalkan setoran yang salah: barang kembali jadi titipan, retur bersamanya ikut dibatalkan.
create or replace function public.void_consignment_sale(p_sale_id uuid, p_reason text, p_refund boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := public.order_require_permission('consignment.settle');
  v_sale public.consignment_sales%rowtype;
begin
  if length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan wajib diisi (minimal 3 karakter)' using errcode = '22023';
  end if;
  select * into v_sale from public.consignment_sales s where s.id = p_sale_id;
  if not found then
    raise exception 'setoran tidak ditemukan' using errcode = '22023';
  end if;
  perform public.consignment_lock(v_sale.consignment_id);
  select * into v_sale from public.consignment_sales s where s.id = p_sale_id for update;
  if v_sale.voided_at is not null then
    raise exception 'setoran sudah dibatalkan' using errcode = '22023';
  end if;
  if v_sale.paid_amount > 0 then
    if not coalesce(p_refund, false) then
      raise exception 'uang diterima Rp % harus dikembalikan ke reseller', v_sale.paid_amount using errcode = '22023';
    end if;
    insert into public.consignment_payments (consignment_sale_id, payment_method, amount, payment_status, created_by)
    values (p_sale_id, 'cash', v_sale.paid_amount, 'refunded', v_actor);
  end if;
  update public.consignment_items i set sold_quantity = i.sold_quantity - s.quantity_sold
    from public.consignment_sale_items s where s.consignment_sale_id = p_sale_id and s.consignment_item_id = i.id;
  perform public.consignment_undo_return(h.id) from public.consignment_returns h where h.consignment_sale_id = p_sale_id;
  update public.consignment_sales set voided_at = now(), void_reason = left(btrim(p_reason), 300), paid_amount = 0, payment_status = 'pending' where id = p_sale_id;
  perform public.consignment_refresh(v_sale.consignment_id);
  perform public.consignment_audit(v_actor, 'consignment.sale_voided', 'consignment_sale', p_sale_id, format('dikembalikan %s, alasan: %s', v_sale.paid_amount, btrim(p_reason)));
end;
$$;

-- ---------------------------------------------------------------------------
-- Dokumen publik terbatas (tautan berisi UUID acak). Telepon disamarkan; alamat jalan dan
-- catatan hanya keluar untuk admin yang login dengan resellers.view.
-- ---------------------------------------------------------------------------
create or replace function public.consignment_party(p_consignment_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'reseller', jsonb_build_object(
      'name', c.reseller_name,
      'phone', case when p.digits is null then null when a.ok then p.digits
        when length(p.digits) < 9 then repeat('*', length(p.digits))
        else left(p.digits, 4) || repeat('*', length(p.digits) - 8) || right(p.digits, 4) end,
      'address', case when a.ok then c.reseller_address end,
      'city', c.reseller_city, 'province', c.reseller_province),
    'store', jsonb_build_object('name', s.store_name, 'logo_url', s.store_logo_url, 'phone', s.store_phone,
      'address', concat_ws(', ', nullif(s.store_address, ''), nullif(s.store_city, ''), nullif(s.store_province, ''))))
  from public.consignments c
  join public.store_settings s on s.id = 1
  cross join lateral (select nullif(regexp_replace(coalesce(c.reseller_phone, ''), '\D', '', 'g'), '') as digits) p
  cross join lateral (select public.has_admin_permission('resellers.view') as ok) a
  where c.id = p_consignment_id
$$;

create or replace function public.public_consignment_receipt(p_sale_id uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.consignment_party(c.id) || jsonb_build_object(
    'number', s.receipt_number, 'consignment_number', c.consignment_number, 'sale_date', s.sale_date,
    'stock_mode', s.is_stock_balance_mode, 'voided', s.voided_at is not null,
    'items', (select jsonb_agg(jsonb_build_object('id', i.id, 'name', i.product_name_snapshot, 'variant', i.variant_name_snapshot, 'batch', b.batch_number,
        'opening', x.opening_quantity, 'returned', x.quantity_returned, 'ending', x.ending_quantity, 'sold', x.quantity_sold,
        'regular_price', x.regular_price, 'settlement_price', x.settlement_price, 'line_total', x.line_total) order by x.line_no)
      from public.consignment_sale_items x join public.consignment_items i on i.id = x.consignment_item_id
      join public.consignment_batches b on b.id = i.batch_id where x.consignment_sale_id = s.id),
    'commissions', coalesce((select jsonb_agg(jsonb_build_object('source', m.source_name, 'name', i.product_name_snapshot, 'variant', i.variant_name_snapshot,
        'type', m.commission_type, 'rate', m.commission_rate, 'quantity', m.quantity, 'amount', m.commission_amount) order by m.source_name, i.product_name_snapshot, m.id)
      from public.consignment_sale_commissions m join public.consignment_items i on i.id = m.consignment_item_id where m.consignment_sale_id = s.id), '[]'::jsonb),
    'retail', s.total_retail_amount, 'settlement', s.total_settlement_amount, 'profit', s.total_reseller_profit,
    'commission', s.total_special_commission, 'total', s.total_net_payable_to_store,
    'paid', s.paid_amount, 'remaining', s.total_net_payable_to_store - s.paid_amount, 'payment_method', s.payment_method,
    'bank', case when d.due and t.bank_transfer_enabled and nullif(btrim(t.bank_account_number), '') is not null then
      jsonb_build_object('name', t.bank_name, 'number', t.bank_account_number, 'holder', t.bank_account_name) end,
    'qris', case when d.due and public.is_qris_eligible(s.total_net_payable_to_store) and nullif(btrim(t.qris_image_url), '') is not null then
      jsonb_build_object('image_url', t.qris_image_url, 'name', t.qris_name, 'nmid', t.qris_nmid) end)
  from public.consignment_sales s
  join public.consignments c on c.id = s.consignment_id
  join public.store_settings t on t.id = 1
  cross join lateral (select s.voided_at is null and s.paid_amount < s.total_net_payable_to_store as due) d
  where s.id = p_sale_id
$$;

-- p_return_id diisi = berita retur; p_batch_id diisi = surat jalan satu batch; keduanya kosong = semua batch.
create or replace function public.public_consignment_document(p_consignment_id uuid, p_batch_id uuid default null, p_return_id uuid default null)
returns jsonb language sql stable security definer set search_path = '' as $$
  select public.consignment_party(c.id) || jsonb_build_object(
    'number', c.consignment_number, 'consigned_date', c.consigned_date, 'due_date', c.due_date,
    'default_discount', c.default_discount_percentage,
    'notes', case when public.has_admin_permission('resellers.view') then c.notes end,
    'batches', case when p_return_id is null then (select jsonb_agg(jsonb_build_object(
        'number', b.batch_number, 'code', b.batch_code, 'date', b.batch_date, 'due_date', b.due_date,
        'quantity', b.total_quantity, 'retail', b.total_retail_amount, 'net', b.total_net_amount,
        'items', (select jsonb_agg(jsonb_build_object('name', i.product_name_snapshot, 'variant', i.variant_name_snapshot, 'sku', i.sku_snapshot,
            'quantity', i.initial_quantity, 'regular_price', i.regular_price, 'discount', i.discount_percentage, 'settlement_price', i.settlement_price) order by i.line_no)
          from public.consignment_items i where i.batch_id = b.id)) order by b.batch_number)
      from public.consignment_batches b where b.consignment_id = c.id and (p_batch_id is null or b.id = p_batch_id)) end,
    'return', (select jsonb_build_object('number', h.return_number, 'date', h.return_date, 'restocked', h.is_restocked, 'reason', h.reason, 'voided', h.voided_at is not null,
        'items', (select jsonb_agg(jsonb_build_object('name', i.product_name_snapshot, 'variant', i.variant_name_snapshot, 'sku', i.sku_snapshot,
            'batch', b.batch_number, 'quantity', x.quantity) order by b.batch_number, i.line_no)
          from public.consignment_return_items x join public.consignment_items i on i.id = x.consignment_item_id
          join public.consignment_batches b on b.id = i.batch_id where x.consignment_return_id = h.id))
      from public.consignment_returns h where h.id = p_return_id and h.consignment_id = c.id))
  from public.consignments c
  where c.id = p_consignment_id
    and (p_batch_id is null or exists (select 1 from public.consignment_batches b where b.id = p_batch_id and b.consignment_id = c.id))
    and (p_return_id is null or exists (select 1 from public.consignment_returns h where h.id = p_return_id and h.consignment_id = c.id))
$$;

-- ---------------------------------------------------------------------------
-- Grant
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in select p.oid::regprocedure as sig, p.proname from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public' and p.proname in (
             'consignment_audit', 'consignment_lock', 'consignment_refresh', 'consignment_apply_return', 'consignment_undo_return', 'consignment_party',
             'submit_reseller_registration', 'reseller_registration_matches', 'decide_reseller_registration', 'set_reseller_status',
             'set_reseller_special_price', 'set_reseller_commission', 'save_consignment_batch', 'set_consignment_due_date',
             'record_consignment_return', 'void_consignment_return', 'record_consignment_sale', 'record_consignment_payment',
             'void_consignment_sale', 'public_consignment_receipt', 'public_consignment_document') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
    if f.proname in ('submit_reseller_registration', 'public_consignment_receipt', 'public_consignment_document') then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    elsif f.proname not in ('consignment_audit', 'consignment_lock', 'consignment_refresh', 'consignment_apply_return', 'consignment_undo_return', 'consignment_party') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
