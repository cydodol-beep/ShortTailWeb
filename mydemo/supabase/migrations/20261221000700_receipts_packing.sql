-- =============================================================================
-- ShortTail.id — 20261221000700_receipts_packing.sql
-- STATUS: DRAFT. Fase 7: struk publik, batch packing, pengaturan cetak.
-- Sumber: blueprint V2_Updated 3.6, 5.3, 5.4.
-- Prinsip:
--  * public_receipt() adalah satu-satunya jalan publik ke data pesanan. Kuncinya UUID pesanan
--    (acak, 122 bit). Yang keluar hanya field yang ditulis eksplisit di sana: tanpa alamat jalan,
--    catatan, alasan pembatalan, id pelanggan, atau nomor telepon lengkap.
--  * Aturan tampil pembayaran (rekening dan QRIS) dihitung di server, satu untuk semua dokumen.
--  * Packing hanya lewat RPC (izin orders.update_status). Pesanan dikunci dulu, jadi dua petugas
--    tidak bisa mengemas barang yang sama dua kali.
--  * Packing tidak mengubah stok; stok sudah dipotong saat checkout.
-- Idempotent. Harus dijalankan setelah 0600.
-- Rollback: drop fungsi di file ini, tabel packing_batch_items lalu packing_batches, kolom
--   store_settings.print_items_per_page, lalu jalankan lagi order_status_can_move dari 0600.
-- =============================================================================

-- Jumlah item per halaman cetak. NULL = otomatis.
alter table public.store_settings add column if not exists print_items_per_page integer;
alter table public.store_settings drop constraint if exists store_settings_print_items_check;
alter table public.store_settings add constraint store_settings_print_items_check
  check (print_items_per_page between 1 and 100);

-- ---------------------------------------------------------------------------
-- Tabel packing
-- ---------------------------------------------------------------------------
create table if not exists public.packing_batches (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  batch_no integer not null check (batch_no > 0),
  batch_code text not null unique,
  idempotency_key uuid not null unique,
  packed_by text not null,
  notes text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint packing_batches_number_unique unique (order_id, batch_no)
);

create table if not exists public.packing_batch_items (
  id uuid primary key default gen_random_uuid(),
  packing_batch_id uuid not null references public.packing_batches(id) on delete cascade,
  order_item_id uuid not null references public.order_items(id) on delete cascade,
  quantity_packed integer not null check (quantity_packed > 0),
  created_at timestamptz not null default now(),
  constraint packing_batch_items_unique unique (packing_batch_id, order_item_id)
);
create index if not exists idx_packing_batch_items_order_item on public.packing_batch_items(order_item_id);

drop trigger if exists trg_packing_batches_touch on public.packing_batches;
create trigger trg_packing_batches_touch before update on public.packing_batches
  for each row execute function public.touch_updated_at();

alter table public.packing_batches enable row level security;
alter table public.packing_batch_items enable row level security;
revoke all on public.packing_batches, public.packing_batch_items from anon, authenticated;
grant select on public.packing_batches, public.packing_batch_items to authenticated;

drop policy if exists packing_batches_admin_select on public.packing_batches;
create policy packing_batches_admin_select on public.packing_batches
  for select to authenticated using ((select public.has_admin_permission('orders.view')));
drop policy if exists packing_batch_items_admin_select on public.packing_batch_items;
create policy packing_batch_items_admin_select on public.packing_batch_items
  for select to authenticated using ((select public.has_admin_permission('orders.view')));

-- ---------------------------------------------------------------------------
-- 'Partial/Batch packed' -> 'packed' sekarang hanya lewat batch. Jika bisa manual, pesanan
-- bertanda selesai dikemas padahal masih ada sisa barang.
-- ---------------------------------------------------------------------------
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
    when 'packed' then p_to in ('shipped', 'completed')
    when 'shipped' then p_to in ('completed')
    else false end
$$;

-- Status pesanan mengikuti jumlah yang sudah dikemas. Pemanggil wajib sudah mengunci pesanan.
create or replace function public.order_refresh_packing(p_order_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ordered bigint;
  v_packed bigint;
begin
  select coalesce(sum(i.quantity), 0) into v_ordered from public.order_items i where i.order_id = p_order_id;
  select coalesce(sum(bi.quantity_packed), 0) into v_packed
  from public.packing_batch_items bi
  join public.packing_batches b on b.id = bi.packing_batch_id
  where b.order_id = p_order_id;

  update public.orders o
     set status = case
       when v_packed >= v_ordered then 'packed'
       when v_packed > 0 then 'Partial/Batch packed'
       -- Tidak ada batch tersisa: kembali ke status pembayaran.
       when o.remaining_balance = 0 then 'paid'
       when o.paid_amount > 0 or o.payment_method = 'cod' then 'pending'
       else 'quot/unpaid' end
   where o.id = p_order_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: buat (p_batch_id null) atau ubah batch packing
-- p_items: [{order_item_id, quantity}]
-- ---------------------------------------------------------------------------
create or replace function public.save_packing_batch(
  p_idempotency_key uuid,
  p_order_id uuid,
  p_items jsonb,
  p_packed_by text,
  p_notes text default null,
  p_batch_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.update_status');
  v_order public.orders%rowtype;
  v_batch_id uuid;
  v_no integer;
  v_bad text;
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key wajib' using errcode = '22023';
  end if;
  if length(btrim(coalesce(p_packed_by, ''))) < 2 then
    raise exception 'nama pengemas wajib diisi' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'pilih minimal satu barang' using errcode = '22023';
  end if;
  select * into v_order from public.orders o where o.id = p_order_id for update;
  if not found then
    raise exception 'pesanan tidak ditemukan' using errcode = '22023';
  end if;

  if p_batch_id is null then
    -- Klik ganda: kembalikan batch yang sudah dibuat.
    select b.id into v_batch_id from public.packing_batches b
     where b.idempotency_key = p_idempotency_key and b.order_id = p_order_id;
    if found then
      return v_batch_id;
    end if;
    if v_order.status not in ('quot/unpaid', 'pending', 'paid', 'Partial/Batch packed') then
      raise exception 'pesanan berstatus % tidak bisa dikemas lagi', v_order.status using errcode = '22023';
    end if;
  else
    if not exists (select 1 from public.packing_batches b where b.id = p_batch_id and b.order_id = p_order_id) then
      raise exception 'batch tidak ditemukan' using errcode = '22023';
    end if;
    if v_order.status not in ('Partial/Batch packed', 'packed') then
      raise exception 'batch pada pesanan berstatus % tidak bisa diubah', v_order.status using errcode = '22023';
    end if;
  end if;

  if exists (
    select 1 from jsonb_to_recordset(p_items) as x(order_item_id uuid, quantity integer)
    where x.quantity is null or x.quantity <= 0
       or not exists (select 1 from public.order_items i where i.id = x.order_item_id and i.order_id = p_order_id)
  ) then
    raise exception 'barang atau jumlah tidak valid' using errcode = '22023';
  end if;
  if (select count(*) <> count(distinct x.order_item_id)
      from jsonb_to_recordset(p_items) as x(order_item_id uuid, quantity integer)) then
    raise exception 'barang yang sama tertulis dua kali' using errcode = '22023';
  end if;

  -- Sisa = dipesan dikurangi batch lain (batch yang sedang diubah tidak dihitung).
  select format('%s (sisa %s)', i.product_name_snapshot || coalesce(' / ' || i.variant_name_snapshot, ''), i.quantity - s.packed)
    into v_bad
  from jsonb_to_recordset(p_items) as x(order_item_id uuid, quantity integer)
  join public.order_items i on i.id = x.order_item_id
  cross join lateral (
    select coalesce(sum(bi.quantity_packed), 0) as packed
    from public.packing_batch_items bi
    where bi.order_item_id = i.id and bi.packing_batch_id is distinct from p_batch_id
  ) s
  where x.quantity > i.quantity - s.packed
  order by i.line_no
  limit 1;
  if v_bad is not null then
    raise exception 'jumlah melebihi sisa: %', v_bad using errcode = '22023';
  end if;

  if p_batch_id is null then
    select coalesce(max(b.batch_no), 0) + 1 into v_no from public.packing_batches b where b.order_id = p_order_id;
    insert into public.packing_batches (order_id, batch_no, batch_code, idempotency_key, packed_by, notes, created_by)
    values (p_order_id, v_no, v_order.custom_order_id || '-B' || v_no, p_idempotency_key,
            btrim(p_packed_by), nullif(btrim(p_notes), ''), v_actor)
    returning id into v_batch_id;
  else
    v_batch_id := p_batch_id;
    update public.packing_batches b
       set packed_by = btrim(p_packed_by), notes = nullif(btrim(p_notes), '')
     where b.id = v_batch_id;
    delete from public.packing_batch_items bi where bi.packing_batch_id = v_batch_id;
  end if;
  insert into public.packing_batch_items (packing_batch_id, order_item_id, quantity_packed)
  select v_batch_id, x.order_item_id, x.quantity
  from jsonb_to_recordset(p_items) as x(order_item_id uuid, quantity integer);

  perform public.order_refresh_packing(p_order_id);
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  select v_actor, case when p_batch_id is null then 'packing.created' else 'packing.updated' end, 'order', p_order_id::text,
         format('%s, %s barang, oleh %s', b.batch_code,
                (select sum(bi.quantity_packed) from public.packing_batch_items bi where bi.packing_batch_id = b.id), b.packed_by)
  from public.packing_batches b where b.id = v_batch_id;
  return v_batch_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: hapus batch. Jumlahnya kembali ke antrean "belum dikemas".
-- ---------------------------------------------------------------------------
create or replace function public.delete_packing_batch(p_batch_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('orders.update_status');
  v_order_id uuid;
  v_status text;
  v_code text;
begin
  select b.order_id into v_order_id from public.packing_batches b where b.id = p_batch_id;
  if not found then
    raise exception 'batch tidak ditemukan' using errcode = '22023';
  end if;
  select o.status into v_status from public.orders o where o.id = v_order_id for update;
  if v_status not in ('Partial/Batch packed', 'packed') then
    raise exception 'batch pada pesanan berstatus % tidak bisa dihapus', v_status using errcode = '22023';
  end if;
  delete from public.packing_batches b where b.id = p_batch_id returning b.batch_code into v_code;
  if not found then
    raise exception 'batch tidak ditemukan' using errcode = '22023';
  end if;
  perform public.order_refresh_packing(v_order_id);
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'packing.deleted', 'order', v_order_id::text, v_code);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC publik: struk digital. Mengembalikan NULL jika tidak ada.
-- jsonb di sini hanya bentuk respons; tidak ada kolom JSON di tabel.
-- ---------------------------------------------------------------------------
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

-- ---------------------------------------------------------------------------
-- Hak eksekusi
-- ---------------------------------------------------------------------------
revoke all on function public.order_status_can_move(text, text) from public, anon, authenticated;
revoke all on function public.order_refresh_packing(uuid) from public, anon, authenticated;
revoke all on function public.save_packing_batch(uuid, uuid, jsonb, text, text, uuid) from public, anon;
grant execute on function public.save_packing_batch(uuid, uuid, jsonb, text, text, uuid) to authenticated;
revoke all on function public.delete_packing_batch(uuid) from public, anon;
grant execute on function public.delete_packing_batch(uuid) to authenticated;
revoke all on function public.public_receipt(uuid) from public;
grant execute on function public.public_receipt(uuid) to anon, authenticated;

notify pgrst, 'reload schema';
