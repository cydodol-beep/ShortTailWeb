-- =============================================================================
-- ShortTail.id — 20261221000500_store_settings_shipping.sql
-- STATUS: DRAFT. Fase 5: pengaturan toko, pembayaran (transfer bank, QRIS), pengiriman.
-- Sumber: blueprint V2_Updated 3.1, 3.3, dan 3.10 (bagian pengaturan).
-- Keputusan yang diambil di draf ini (lihat dokumen fase):
--  * cashier_pin TIDAK disimpan di sini. Belum ada keputusan cara penyimpanannya (hash).
--  * cost_per_kg di shipping_methods TIDAK disertakan. Perhitungan hanya dari shipping_method_rates.
--  * Logo dan gambar QRIS disimpan sebagai URL. Penyimpanan file (storage bucket) dibuat terpisah.
--  * Rumus ongkir: base_fee + max(ceil(max(0, berat - min_berat) / 1000) - 1, 0) * additional_fee_per_kg
--    (base_fee mencakup kg pertama pada pita).
--  * Gratis ongkir jika diaktifkan dan subtotal >= ambang.
-- Idempotent.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- store_settings: satu baris (id = 1)
-- ---------------------------------------------------------------------------
create table if not exists public.store_settings (
  id smallint primary key default 1 check (id = 1),
  store_name text not null default 'ShortTail.id',
  store_description text,
  store_logo_url text,
  store_email text,
  store_phone text,
  store_address text,
  store_city text,
  store_province text,
  store_postal_code text,
  store_currency text not null default 'IDR' check (store_currency = 'IDR'),
  store_timezone text not null default 'Asia/Jakarta',
  receipt_footer text,
  tax_rate numeric(5,2) not null default 0 check (tax_rate >= 0 and tax_rate <= 100),
  shipping_origin_city_id text,
  free_shipping_enabled boolean not null default false,
  free_shipping_threshold numeric(12,2) not null default 0 check (free_shipping_threshold >= 0),
  default_shipping_fee numeric(12,2) not null default 0 check (default_shipping_fee >= 0),
  enable_cod boolean not null default false,
  cod_fee numeric(12,2) not null default 0 check (cod_fee >= 0),
  processing_days integer not null default 1 check (processing_days >= 0),
  bank_transfer_enabled boolean not null default true,
  bank_name text,
  bank_account_number text,
  bank_account_name text,
  qris_enabled boolean not null default true,
  qris_max_amount numeric(12,2) not null default 350000 check (qris_max_amount >= 0),
  qris_image_url text,
  qris_name text,
  qris_nmid text,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);

insert into public.store_settings (id) values (1) on conflict (id) do nothing;

drop trigger if exists trg_store_settings_touch on public.store_settings;
create trigger trg_store_settings_touch before update on public.store_settings
  for each row execute function public.touch_updated_at();

create or replace function public.store_settings_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

drop trigger if exists trg_store_settings_stamp on public.store_settings;
create trigger trg_store_settings_stamp before update on public.store_settings
  for each row execute function public.store_settings_stamp();

-- ---------------------------------------------------------------------------
-- shipping_methods
-- ---------------------------------------------------------------------------
create table if not exists public.shipping_methods (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  logo_url text,
  courier_code text not null,
  service_code text not null,
  etd_label text,
  description text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_methods_courier_service_unique unique (courier_code, service_code)
);

drop trigger if exists trg_shipping_methods_touch on public.shipping_methods;
create trigger trg_shipping_methods_touch before update on public.shipping_methods
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- shipping_method_rates: tarif per provinsi/kota, layanan, dan pita berat
-- ---------------------------------------------------------------------------
create table if not exists public.shipping_method_rates (
  id uuid primary key default gen_random_uuid(),
  shipping_method_id uuid not null references public.shipping_methods(id) on delete cascade,
  province_code text not null,
  province_name text not null,
  city_code text,
  city_name text,
  service_code text not null,
  min_weight_grams integer not null default 0 check (min_weight_grams >= 0),
  max_weight_grams integer,
  base_fee numeric(12,2) not null check (base_fee >= 0),
  additional_fee_per_kg numeric(12,2) not null default 0 check (additional_fee_per_kg >= 0),
  etd_min_days integer not null default 1 check (etd_min_days >= 0),
  etd_max_days integer not null default 1,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shipping_rates_max_gt_min check (max_weight_grams is null or max_weight_grams > min_weight_grams),
  constraint shipping_rates_etd_order check (etd_max_days >= etd_min_days)
);

create unique index if not exists shipping_rates_unique_band
  on public.shipping_method_rates (shipping_method_id, province_code, coalesce(city_code, ''), service_code, min_weight_grams);
create index if not exists idx_shipping_rates_lookup on public.shipping_method_rates (shipping_method_id, province_code, city_code);

drop trigger if exists trg_shipping_rates_touch on public.shipping_method_rates;
create trigger trg_shipping_rates_touch before update on public.shipping_method_rates
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- Fungsi bersama: QRIS eligibility dan kutipan ongkir.
-- Dipakai storefront (anon), POS (authenticated), struk, dan invoice.
-- ---------------------------------------------------------------------------
create or replace function public.is_qris_eligible(p_total numeric)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select s.qris_enabled and p_total is not null and p_total <= s.qris_max_amount
       from public.store_settings s where s.id = 1),
    false)
$$;

create or replace function public.shipping_quote(
  p_method_id uuid,
  p_province_code text,
  p_city_code text,
  p_weight_grams integer,
  p_subtotal numeric
)
returns table (
  quote_rate_id uuid,
  quote_fee numeric,
  quote_etd_min integer,
  quote_etd_max integer,
  quote_is_free boolean
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_rate public.shipping_method_rates%rowtype;
  v_settings public.store_settings%rowtype;
  v_fee numeric;
  v_free boolean := false;
begin
  if p_weight_grams is null or p_weight_grams < 0 then
    raise exception 'berat tidak valid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.shipping_methods m where m.id = p_method_id and m.is_active) then
    raise exception 'metode pengiriman tidak aktif' using errcode = '22023';
  end if;

  select r.* into v_rate
  from public.shipping_method_rates r
  where r.shipping_method_id = p_method_id
    and r.is_active
    and r.province_code = p_province_code
    and (r.city_code is null or r.city_code = p_city_code)
    and p_weight_grams >= r.min_weight_grams
    and (r.max_weight_grams is null or p_weight_grams <= r.max_weight_grams)
  order by (r.city_code is not null) desc, r.min_weight_grams desc
  limit 1;

  if not found then
    raise exception 'tarif tidak tersedia untuk tujuan dan berat ini' using errcode = '22023';
  end if;

  -- base_fee mencakup kg pertama pada pita; setiap kg berikutnya ditambah additional_fee_per_kg.
  v_fee := v_rate.base_fee
         + greatest(ceil(greatest(p_weight_grams - v_rate.min_weight_grams, 0) / 1000.0) - 1, 0)
           * v_rate.additional_fee_per_kg;

  select s.* into v_settings from public.store_settings s where s.id = 1;
  if v_settings.free_shipping_enabled and coalesce(p_subtotal, 0) >= v_settings.free_shipping_threshold then
    v_fee := 0;
    v_free := true;
  end if;

  return query select v_rate.id, v_fee, v_rate.etd_min_days, v_rate.etd_max_days, v_free;
end;
$$;

-- ---------------------------------------------------------------------------
-- Diagnostik (baca saja). Tidak melakukan perbaikan otomatis.
-- ---------------------------------------------------------------------------
create or replace function public.store_settings_diagnostics()
returns table (
  check_name text,
  check_status text,
  check_detail text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  s public.store_settings%rowtype;
  v_methods_without_rates bigint;
begin
  if not (public.has_admin_permission('store_settings.view') or public.has_admin_permission('shipping.view')) then
    raise exception 'forbidden: store_settings.view' using errcode = '42501';
  end if;

  select * into s from public.store_settings where id = 1;

  return query select 'Transfer bank'::text,
    case when not s.bank_transfer_enabled then 'warn' when s.bank_name is null or s.bank_account_number is null then 'warn' else 'ok' end,
    case when s.bank_name is null or s.bank_account_number is null then 'Data rekening belum lengkap' else 'Rekening terisi' end;

  return query select 'QRIS'::text,
    case when s.qris_enabled and s.qris_max_amount <= 0 then 'warn' else 'ok' end,
    case when s.qris_enabled then 'Aktif, batas Rp ' || s.qris_max_amount::text else 'Nonaktif' end;

  select count(*) into v_methods_without_rates
  from public.shipping_methods m
  where m.is_active and not exists (
    select 1 from public.shipping_method_rates r where r.shipping_method_id = m.id and r.is_active
  );

  return query select 'Metode pengiriman tanpa tarif'::text,
    case when v_methods_without_rates > 0 then 'warn' else 'ok' end,
    v_methods_without_rates::text || ' metode aktif belum punya tarif';
end;
$$;

-- ---------------------------------------------------------------------------
-- Audit perubahan pengaturan toko
-- ---------------------------------------------------------------------------
create or replace function public.store_settings_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values ((select auth.uid()), 'store_settings.updated', 'store_settings', null, 'pengaturan toko diubah');
  return new;
end;
$$;

drop trigger if exists trg_store_settings_audit on public.store_settings;
create trigger trg_store_settings_audit after update on public.store_settings
  for each row execute function public.store_settings_audit();

-- ---------------------------------------------------------------------------
-- RLS dan grant
-- ---------------------------------------------------------------------------
alter table public.store_settings enable row level security;
alter table public.shipping_methods enable row level security;
alter table public.shipping_method_rates enable row level security;

revoke all on public.store_settings, public.shipping_methods, public.shipping_method_rates from anon, authenticated;
grant select on public.store_settings to anon, authenticated;
grant update on public.store_settings to authenticated;
grant select on public.shipping_methods to anon, authenticated;
grant insert, update, delete on public.shipping_methods to authenticated;
grant select, insert, update, delete on public.shipping_method_rates to authenticated;

-- Pengaturan toko boleh dibaca publik (nama, rekening, QRIS). Tidak ada data rahasia di sini.
drop policy if exists store_settings_public_read on public.store_settings;
create policy store_settings_public_read on public.store_settings
  for select to anon, authenticated
  using (true);

drop policy if exists store_settings_admin_update on public.store_settings;
create policy store_settings_admin_update on public.store_settings
  for update to authenticated
  using ((select public.has_admin_permission('store_settings.update')))
  with check ((select public.has_admin_permission('store_settings.update')));

drop policy if exists shipping_methods_public_active on public.shipping_methods;
create policy shipping_methods_public_active on public.shipping_methods
  for select to anon, authenticated
  using (is_active);

drop policy if exists shipping_methods_admin_select on public.shipping_methods;
create policy shipping_methods_admin_select on public.shipping_methods
  for select to authenticated
  using ((select public.has_admin_permission('shipping.view')));

drop policy if exists shipping_methods_admin_write on public.shipping_methods;
create policy shipping_methods_admin_write on public.shipping_methods
  for all to authenticated
  using ((select public.has_admin_permission('shipping.manage')))
  with check ((select public.has_admin_permission('shipping.manage')));

drop policy if exists shipping_rates_admin_select on public.shipping_method_rates;
create policy shipping_rates_admin_select on public.shipping_method_rates
  for select to authenticated
  using ((select public.has_admin_permission('shipping.view')));

drop policy if exists shipping_rates_admin_write on public.shipping_method_rates;
create policy shipping_rates_admin_write on public.shipping_method_rates
  for all to authenticated
  using ((select public.has_admin_permission('shipping.manage')))
  with check ((select public.has_admin_permission('shipping.manage')));

-- Hak eksekusi fungsi bersama
revoke all on function public.is_qris_eligible(numeric) from public;
grant execute on function public.is_qris_eligible(numeric) to anon, authenticated;

revoke all on function public.shipping_quote(uuid, text, text, integer, numeric) from public;
grant execute on function public.shipping_quote(uuid, text, text, integer, numeric) to anon, authenticated;

revoke all on function public.store_settings_diagnostics() from public, anon;
grant execute on function public.store_settings_diagnostics() to authenticated;

revoke all on function public.store_settings_stamp() from public, anon, authenticated;
revoke all on function public.store_settings_audit() from public, anon, authenticated;
