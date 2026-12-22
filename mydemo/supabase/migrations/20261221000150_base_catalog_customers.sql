-- =============================================================================
-- ShortTail.id — 20261221000050_base_catalog_customers.sql
-- STATUS: DRAFT (PROPOSED). Belum dijalankan.
-- Konteks: audit live (project dev) menunjukkan schema public masih kosong.
-- Sumber: blueprint V2_Updated bagian 3.2, 3.4, 3.5.
-- Kolom yang belum dikonfirmasi bisnis dibiarkan nullable atau tanpa CHECK, dan dicatat
-- sebagai keputusan. Tidak ada kolom JSON/JSONB.
-- Idempotent: aman dijalankan ulang.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- categories (blueprint 3.2)
-- ---------------------------------------------------------------------------
create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slug text not null unique,
  description text,
  image_url text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_categories_active_sort on public.categories(is_active, sort_order);

-- ---------------------------------------------------------------------------
-- products (blueprint 3.4)
-- ---------------------------------------------------------------------------
create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  sku text unique,
  category text,                       -- kolom teks legacy (blueprint menyebut `category`), dipertahankan untuk kompatibilitas
  category_id uuid references public.categories(id) on delete set null,
  base_price numeric(12,2) not null default 0 check (base_price >= 0),
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  condition text,
  has_variants boolean not null default false,
  unit_weight_grams integer check (unit_weight_grams is null or unit_weight_grams >= 0),
  is_active boolean not null default true,
  status text,                         -- nilai belum dikonfirmasi bisnis, lihat keputusan di dokumen fase 2
  main_image_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_products_category_id on public.products(category_id);
create index if not exists idx_products_active on public.products(is_active);
create index if not exists idx_products_created_desc on public.products(created_at desc);

-- ---------------------------------------------------------------------------
-- product_variants (blueprint 3.4)
-- ---------------------------------------------------------------------------
create table if not exists public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products(id) on delete cascade,
  variant_name text not null,
  sku text unique,
  variant_image_url text,
  unit_label text,
  weight_grams integer check (weight_grams is null or weight_grams >= 0),
  price_adjustment numeric(12,2) not null default 0,
  stock_quantity integer not null default 0 check (stock_quantity >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_product_variants_product_id on public.product_variants(product_id);

-- ---------------------------------------------------------------------------
-- customers (blueprint 3.5). Kolom auth dan telepon ternormalisasi ada di 20261221000200.
-- Kolom demografi tidak dibuat: belum ada basis pengumpulan yang disetujui.
-- ---------------------------------------------------------------------------
create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  phone text,                          -- nullable: data legacy belum diaudit; WhatsApp wajib hanya untuk pendaftaran baru
  address text,
  province text,
  city text,
  postcode text,
  is_reseller boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists idx_customers_phone on public.customers(phone);
create index if not exists idx_customers_name on public.customers(name);

-- ---------------------------------------------------------------------------
-- RLS dan grant
-- Katalog publik: anon hanya melihat kategori, produk, dan varian yang aktif.
-- Tulis: hanya admin dengan permission yang sesuai. Tidak ada akses anon untuk tulis.
-- ---------------------------------------------------------------------------
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.customers enable row level security;

revoke all on public.categories, public.products, public.product_variants, public.customers from anon, authenticated;

grant select on public.categories, public.products, public.product_variants to anon;
grant select, insert, update, delete on public.categories, public.products, public.product_variants to authenticated;
grant select, insert, update, delete on public.customers to authenticated;

-- Katalog publik aktif
drop policy if exists categories_public_active on public.categories;
create policy categories_public_active on public.categories
  for select to anon, authenticated
  using (is_active);

drop policy if exists products_public_active on public.products;
create policy products_public_active on public.products
  for select to anon, authenticated
  using (is_active);

drop policy if exists product_variants_public_active on public.product_variants;
create policy product_variants_public_active on public.product_variants
  for select to anon, authenticated
  using (
    is_active
    and exists (select 1 from public.products p where p.id = product_variants.product_id and p.is_active)
  );

-- Admin: baca dan kelola sesuai permission
drop policy if exists categories_admin_select on public.categories;
create policy categories_admin_select on public.categories
  for select to authenticated
  using ((select public.has_admin_permission('categories.view')));

drop policy if exists categories_admin_write on public.categories;
create policy categories_admin_write on public.categories
  for all to authenticated
  using ((select public.has_admin_permission('categories.manage')))
  with check ((select public.has_admin_permission('categories.manage')));

drop policy if exists products_admin_select on public.products;
create policy products_admin_select on public.products
  for select to authenticated
  using ((select public.has_admin_permission('products.view')));

drop policy if exists products_admin_insert on public.products;
create policy products_admin_insert on public.products
  for insert to authenticated
  with check ((select public.has_admin_permission('products.create')));

drop policy if exists products_admin_update on public.products;
create policy products_admin_update on public.products
  for update to authenticated
  using ((select public.has_admin_permission('products.update')))
  with check ((select public.has_admin_permission('products.update')));

drop policy if exists products_admin_delete on public.products;
create policy products_admin_delete on public.products
  for delete to authenticated
  using ((select public.has_admin_permission('products.delete')));

drop policy if exists product_variants_admin_select on public.product_variants;
create policy product_variants_admin_select on public.product_variants
  for select to authenticated
  using ((select public.has_admin_permission('products.view')));

drop policy if exists product_variants_admin_write on public.product_variants;
create policy product_variants_admin_write on public.product_variants
  for all to authenticated
  using ((select public.has_admin_permission('products.update')))
  with check ((select public.has_admin_permission('products.update')));

drop policy if exists customers_admin_select on public.customers;
create policy customers_admin_select on public.customers
  for select to authenticated
  using ((select public.has_admin_permission('customers.view')));

drop policy if exists customers_admin_insert on public.customers;
create policy customers_admin_insert on public.customers
  for insert to authenticated
  with check ((select public.has_admin_permission('customers.create')));

drop policy if exists customers_admin_update on public.customers;
create policy customers_admin_update on public.customers
  for update to authenticated
  using ((select public.has_admin_permission('customers.update')))
  with check ((select public.has_admin_permission('customers.update')));

drop policy if exists customers_admin_delete on public.customers;
create policy customers_admin_delete on public.customers
  for delete to authenticated
  using ((select public.has_admin_permission('customers.delete')));

-- Catatan keamanan:
-- 1. products.update mengizinkan perubahan harga. Blueprint memisahkan products.update_price.
--    Pemisahan kolom harga (trigger atau RPC) ditunda sampai keputusan Fase 4.
-- 2. Policy customers_select_linked_self dari 20261221000200 tetap berlaku untuk pelanggan.
