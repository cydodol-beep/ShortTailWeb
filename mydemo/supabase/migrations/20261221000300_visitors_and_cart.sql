-- =============================================================================
-- ShortTail.id — 20261221000300_visitors_and_cart.sql
-- STATUS: DRAFT (PROPOSED). Belum dijalankan.
-- Sumber: blueprint V2_Updated bagian 3.11B.
-- Prasyarat KERAS: public.products dan public.product_variants sudah ada dan
-- sudah diverifikasi di skema live. Migrasi ini gagal jika tidak ada.
-- Akses tulis keranjang tamu hanya lewat RPC (didesain di Fase 9). Tidak ada
-- akses langsung untuk anon.
-- =============================================================================

do $$
begin
  if to_regclass('public.products') is null or to_regclass('public.product_variants') is null then
    raise exception 'products/product_variants belum ada atau belum diverifikasi. Jalankan setelah audit katalog.';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- store_visitors: hanya hash token acak. Token mentah tidak pernah disimpan.
-- ---------------------------------------------------------------------------
create table if not exists public.store_visitors (
  id uuid primary key default gen_random_uuid(),
  visitor_token_hash text not null unique,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  expires_at timestamptz not null,
  converted_customer_id uuid references public.customers(id) on delete set null,
  converted_auth_user_id uuid references auth.users(id) on delete set null,
  conversion_status text not null default 'visitor'
    check (conversion_status in ('visitor', 'authenticated_profile_incomplete', 'customer')),
  created_at timestamptz not null default now(),
  constraint store_visitors_expiry_after_seen check (expires_at > first_seen_at)
);
create index if not exists idx_store_visitors_converted_customer on public.store_visitors(converted_customer_id);
create index if not exists idx_store_visitors_converted_auth on public.store_visitors(converted_auth_user_id);
create index if not exists idx_store_visitors_expires_at on public.store_visitors(expires_at);

-- ---------------------------------------------------------------------------
-- shopping_carts
-- ---------------------------------------------------------------------------
create table if not exists public.shopping_carts (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid references public.store_visitors(id) on delete set null,
  customer_id uuid references public.customers(id) on delete cascade,
  auth_user_id uuid references auth.users(id) on delete cascade,
  cart_status text not null default 'active'
    check (cart_status in ('active', 'converted_to_order', 'abandoned', 'expired')),
  currency_code text not null default 'IDR' check (currency_code = 'IDR'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz
);

-- Paling banyak satu cart aktif per visitor dan per customer.
create unique index if not exists shopping_carts_one_active_per_visitor
  on public.shopping_carts(visitor_id) where cart_status = 'active' and visitor_id is not null;
create unique index if not exists shopping_carts_one_active_per_customer
  on public.shopping_carts(customer_id) where cart_status = 'active' and customer_id is not null;
create unique index if not exists shopping_carts_one_active_per_auth_user
  on public.shopping_carts(auth_user_id) where cart_status = 'active' and auth_user_id is not null;
create index if not exists idx_shopping_carts_auth_user on public.shopping_carts(auth_user_id);
create index if not exists idx_shopping_carts_status_expires on public.shopping_carts(cart_status, expires_at);

-- ---------------------------------------------------------------------------
-- shopping_cart_items
-- variant_id bisa NULL. Kunci unik memakai variant_key agar NULL dianggap sama.
-- ---------------------------------------------------------------------------
create table if not exists public.shopping_cart_items (
  id uuid primary key default gen_random_uuid(),
  cart_id uuid not null references public.shopping_carts(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  variant_id uuid references public.product_variants(id) on delete restrict,
  variant_key uuid generated always as (coalesce(variant_id, '00000000-0000-0000-0000-000000000000'::uuid)) stored,
  quantity integer not null check (quantity > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shopping_cart_items_unique_line unique (cart_id, product_id, variant_key)
);
create index if not exists idx_shopping_cart_items_product on public.shopping_cart_items(product_id);
create index if not exists idx_shopping_cart_items_variant on public.shopping_cart_items(variant_id);

-- ---------------------------------------------------------------------------
-- RLS: tolak default. Tidak ada policy untuk anon. Authenticated hanya bisa membaca
-- keranjang miliknya sendiri. Tulis lewat RPC SECURITY DEFINER (Fase 9).
-- ---------------------------------------------------------------------------
alter table public.store_visitors enable row level security;
alter table public.shopping_carts enable row level security;
alter table public.shopping_cart_items enable row level security;

revoke all on public.store_visitors, public.shopping_carts, public.shopping_cart_items
  from anon, authenticated;

grant select on public.shopping_carts to authenticated;
grant select on public.shopping_cart_items to authenticated;

drop policy if exists shopping_carts_select_own on public.shopping_carts;
create policy shopping_carts_select_own on public.shopping_carts
  for select to authenticated
  using (
    auth_user_id = (select auth.uid())
    or customer_id in (
      select c.id from public.customers c where c.auth_user_id = (select auth.uid())
    )
  );

drop policy if exists shopping_cart_items_select_own on public.shopping_cart_items;
create policy shopping_cart_items_select_own on public.shopping_cart_items
  for select to authenticated
  using (
    cart_id in (
      select sc.id from public.shopping_carts sc
      where sc.auth_user_id = (select auth.uid())
         or sc.customer_id in (
           select c.id from public.customers c where c.auth_user_id = (select auth.uid())
         )
    )
  );
