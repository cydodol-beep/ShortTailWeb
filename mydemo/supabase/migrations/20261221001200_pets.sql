-- =============================================================================
-- ShortTail.id — 20261221001200_pets.sql
-- STATUS: DRAFT. Fase 10: profil anabul, Lost & Found, dan Anabul Passport.
-- Sumber: blueprint V2_Updated 3.11A, 6.5, 6.6.
-- Prinsip:
--  * Satu anabul satu baris. Riwayat ada di tabel anak, tidak ada kolom JSON.
--  * Pemilik dan admin hanya bisa menulis kolom yang diberi GRANT, dan klien hanya mengirim kolom
--    yang diubah. Menyimpan satu fitur tidak mungkin menghapus isian fitur lain.
--  * Hanya admin (pets.manage_links) yang mengaktifkan Lost & Found atau Passport. Saat pertama
--    diaktifkan, dibuat token acak permanen. Mematikan dan menyalakan lagi memakai token yang sama.
--  * Halaman publik hanya lewat public_pet(token, jenis), yang mengirim kolom terpilih saja.
-- Idempotent.
-- =============================================================================

insert into public.admin_permissions (code, module, action, description) values
  ('pets.manage_links', 'pets', 'manage_links', 'Mengaktifkan Lost & Found dan Passport, serta mengganti tautan QR')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Tabel
-- ---------------------------------------------------------------------------
create table if not exists public.customer_pets (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  -- Nomor tag yang mudah disebut manusia. Bukan rahasia dan tidak bisa dipakai membuka halaman.
  tag_number bigint generated always as identity (start with 1001) unique,
  pet_name text not null check (char_length(btrim(pet_name)) between 1 and 60),
  pet_type text not null check (pet_type in ('cat', 'dog', 'horse', 'bird', 'rabbit', 'hamster', 'sugar_glider', 'reptile', 'other')),
  breed text check (char_length(breed) <= 80),
  gender text check (gender in ('male', 'female')),
  weight_kg numeric(6,2) check (weight_kg > 0),
  birth_date date check (birth_date >= date '1950-01-01'),
  color_markings text check (char_length(color_markings) <= 200),
  photo_storage_path text,
  favorite_food text check (char_length(favorite_food) <= 300),
  character_notes text check (char_length(character_notes) <= 1000),
  preferences text check (char_length(preferences) <= 1000),
  special_notes text check (char_length(special_notes) <= 1000),
  temperament text check (char_length(temperament) <= 40),
  microchip_number text check (char_length(microchip_number) <= 40),
  sterilized boolean,
  show_lost_found_details boolean not null default false,
  lost_found_gps_enabled boolean not null default false,
  passport_gps_enabled boolean not null default true,
  -- Teks melengkung di atas foto.
  lost_found_note text check (char_length(lost_found_note) <= 40),
  lost_found_custom_message text check (char_length(lost_found_custom_message) <= 600),
  lost_found_button_label text check (char_length(lost_found_button_label) <= 40),
  passport_whatsapp_message text check (char_length(passport_whatsapp_message) <= 600),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists idx_customer_pets_customer on public.customer_pets(customer_id);

create table if not exists public.pet_public_links (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  link_type text not null check (link_type in ('lost_found', 'passport')),
  permanent_token text not null unique check (permanent_token ~ '^[A-Za-z0-9_-]{22}$'),
  public_path text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (pet_id, link_type)
);

create table if not exists public.pet_vaccinations (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  vaccine_name text not null check (char_length(btrim(vaccine_name)) between 1 and 120),
  administered_on date,
  next_due_on date,
  clinic_name text check (char_length(clinic_name) <= 120),
  veterinarian_name text check (char_length(veterinarian_name) <= 120),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create table if not exists public.pet_allergies (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  allergen text not null check (char_length(btrim(allergen)) between 1 and 120),
  reaction text check (char_length(reaction) <= 300),
  severity text check (severity in ('ringan', 'sedang', 'berat')),
  notes text check (char_length(notes) <= 500),
  created_at timestamptz not null default now()
);
create table if not exists public.pet_medical_notes (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  recorded_on date,
  record_type text check (char_length(record_type) <= 80),
  description text not null check (char_length(btrim(description)) between 1 and 1000),
  clinic_name text check (char_length(clinic_name) <= 120),
  veterinarian_name text check (char_length(veterinarian_name) <= 120),
  created_at timestamptz not null default now()
);
create table if not exists public.pet_veterinarian_contacts (
  id uuid primary key default gen_random_uuid(),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  clinic_name text check (char_length(clinic_name) <= 120),
  veterinarian_name text check (char_length(veterinarian_name) <= 120),
  phone text check (char_length(phone) <= 25),
  address text check (char_length(address) <= 300),
  notes text check (char_length(notes) <= 500),
  is_primary boolean not null default false,
  created_at timestamptz not null default now(),
  constraint pet_vet_named check (coalesce(btrim(clinic_name), btrim(veterinarian_name), '') <> '')
);
create index if not exists idx_pet_vaccinations_pet on public.pet_vaccinations(pet_id);
create index if not exists idx_pet_allergies_pet on public.pet_allergies(pet_id);
create index if not exists idx_pet_medical_notes_pet on public.pet_medical_notes(pet_id);
create index if not exists idx_pet_vets_pet on public.pet_veterinarian_contacts(pet_id);

drop trigger if exists customer_pets_touch on public.customer_pets;
create trigger customer_pets_touch before update on public.customer_pets
  for each row execute function public.touch_updated_at();
drop trigger if exists pet_public_links_touch on public.pet_public_links;
create trigger pet_public_links_touch before update on public.pet_public_links
  for each row execute function public.touch_updated_at();

-- ---------------------------------------------------------------------------
-- RLS dan grant per kolom
-- ---------------------------------------------------------------------------
create or replace function public.is_my_customer(p_customer_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.customers c
    where c.id = p_customer_id and c.auth_user_id = (select auth.uid()))
$$;

-- p_action: view untuk membaca, update untuk mengubah profil dan riwayatnya.
create or replace function public.can_access_pet(p_pet_id uuid, p_action text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.customer_pets p join public.customers c on c.id = p.customer_id
      where p.id = p_pet_id and c.auth_user_id = (select auth.uid()))
    or (p_action in ('view', 'update') and public.has_admin_permission('pets.' || p_action))
$$;

create or replace function public.pet_has_link(p_pet_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.pet_public_links l where l.pet_id = p_pet_id)
$$;

alter table public.customer_pets enable row level security;
alter table public.pet_public_links enable row level security;
revoke all on public.customer_pets, public.pet_public_links from anon, authenticated;
grant select, delete on public.customer_pets to authenticated;
grant select on public.pet_public_links to authenticated;
grant insert (customer_id) on public.customer_pets to authenticated;
do $$
declare
  -- Tidak termasuk: customer_id (kepemilikan), tag_number, photo_storage_path (hanya Edge Function).
  v_cols constant text := 'pet_name, pet_type, breed, gender, weight_kg, birth_date, color_markings, favorite_food,
    character_notes, preferences, special_notes, temperament, microchip_number, sterilized, show_lost_found_details,
    lost_found_gps_enabled, passport_gps_enabled, lost_found_note, lost_found_custom_message,
    lost_found_button_label, passport_whatsapp_message';
begin
  execute format('grant insert (%s), update (%s) on public.customer_pets to authenticated', v_cols, v_cols);
end $$;

drop policy if exists customer_pets_select on public.customer_pets;
create policy customer_pets_select on public.customer_pets for select to authenticated
  using (public.is_my_customer(customer_id) or (select public.has_admin_permission('pets.view')));
drop policy if exists customer_pets_insert on public.customer_pets;
create policy customer_pets_insert on public.customer_pets for insert to authenticated
  with check (public.is_my_customer(customer_id) or (select public.has_admin_permission('pets.create')));
drop policy if exists customer_pets_update on public.customer_pets;
create policy customer_pets_update on public.customer_pets for update to authenticated
  using (public.is_my_customer(customer_id) or (select public.has_admin_permission('pets.update')))
  with check (public.is_my_customer(customer_id) or (select public.has_admin_permission('pets.update')));
-- Anabul yang sudah punya tautan QR bisa jadi sudah tercetak di tag, jadi hanya admin yang boleh menghapus.
drop policy if exists customer_pets_delete on public.customer_pets;
create policy customer_pets_delete on public.customer_pets for delete to authenticated
  using ((public.is_my_customer(customer_id) and not public.pet_has_link(id))
    or (select public.has_admin_permission('pets.delete')));

drop policy if exists pet_public_links_select on public.pet_public_links;
create policy pet_public_links_select on public.pet_public_links for select to authenticated
  using (public.can_access_pet(pet_id, 'view'));

do $$
declare
  t text;
begin
  foreach t in array array['pet_vaccinations', 'pet_allergies', 'pet_medical_notes', 'pet_veterinarian_contacts'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update, delete on public.%I to authenticated', t);
    execute format('drop policy if exists %I on public.%I', t || '_select', t);
    execute format('create policy %I on public.%I for select to authenticated using (public.can_access_pet(pet_id, ''view''))', t || '_select', t);
    execute format('drop policy if exists %I on public.%I', t || '_insert', t);
    execute format('create policy %I on public.%I for insert to authenticated with check (public.can_access_pet(pet_id, ''update''))', t || '_insert', t);
    execute format('drop policy if exists %I on public.%I', t || '_update', t);
    execute format('create policy %I on public.%I for update to authenticated using (public.can_access_pet(pet_id, ''update'')) with check (public.can_access_pet(pet_id, ''update''))', t || '_update', t);
    execute format('drop policy if exists %I on public.%I', t || '_delete', t);
    execute format('create policy %I on public.%I for delete to authenticated using (public.can_access_pet(pet_id, ''update''))', t || '_delete', t);
  end loop;
end $$;

-- Jejak saat admin menghapus anabul, karena tag yang sudah tercetak ikut mati.
create or replace function public.audit_pet_delete()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if public.is_active_admin() then
    insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
    values ((select auth.uid()), 'pet.deleted', 'customer_pets', old.id::text,
      format('nama=%s, tag=%s, punya_tautan=%s', old.pet_name, old.tag_number, public.pet_has_link(old.id)));
  end if;
  return old;
end
$$;
drop trigger if exists customer_pets_audit_delete on public.customer_pets;
create trigger customer_pets_audit_delete before delete on public.customer_pets
  for each row execute function public.audit_pet_delete();

-- ---------------------------------------------------------------------------
-- Tautan permanen
-- ---------------------------------------------------------------------------
create or replace function public.pet_new_token()
returns text
language sql volatile set search_path = ''
as $$
  -- 122 bit acak dari generator kriptografis Postgres, ditulis 22 karakter aman untuk URL.
  select rtrim(translate(encode(uuid_send(gen_random_uuid()), 'base64'), '+/', '-_'), '=')
$$;

create or replace function public.pet_link_path(p_link_type text, p_token text)
returns text
language sql immutable set search_path = ''
as $$
  select case p_link_type when 'lost_found' then '/t/' else '/p/' end || p_token
$$;

create or replace function public.pet_set_feature(p_pet_id uuid, p_link_type text, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('pets.manage_links');
  v_token text := public.pet_new_token();
begin
  if p_link_type is null or p_link_type not in ('lost_found', 'passport') or p_active is null then
    raise exception 'jenis fitur tidak dikenal' using errcode = '22023';
  end if;
  perform 1 from public.customer_pets p where p.id = p_pet_id for update;
  if not found then
    raise exception 'anabul tidak ditemukan' using errcode = 'P0002';
  end if;
  if p_active then
    insert into public.pet_public_links (pet_id, link_type, permanent_token, public_path)
    values (p_pet_id, p_link_type, v_token, public.pet_link_path(p_link_type, v_token))
    on conflict (pet_id, link_type) do update set is_active = true;
  else
    update public.pet_public_links set is_active = false where pet_id = p_pet_id and link_type = p_link_type;
    if not found then
      return;
    end if;
  end if;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, case when p_active then 'pet_link.activated' else 'pet_link.deactivated' end,
    'customer_pets', p_pet_id::text, 'jenis=' || p_link_type);
end
$$;

-- Mengganti token mematikan tag yang sudah tercetak, jadi butuh alasan dan tercatat.
create or replace function public.pet_rotate_link(p_pet_id uuid, p_link_type text, p_reason text)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('pets.manage_links');
  v_token text := public.pet_new_token();
begin
  if char_length(btrim(coalesce(p_reason, ''))) < 3 then
    raise exception 'alasan mengganti tautan wajib diisi' using errcode = '22023';
  end if;
  update public.pet_public_links
  set permanent_token = v_token, public_path = public.pet_link_path(link_type, v_token)
  where pet_id = p_pet_id and link_type = p_link_type;
  if not found then
    raise exception 'tautan belum pernah dibuat' using errcode = 'P0002';
  end if;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'pet_link.rotated', 'customer_pets', p_pet_id::text,
    format('jenis=%s, alasan=%s', p_link_type, left(btrim(p_reason), 300)));
end
$$;

-- ---------------------------------------------------------------------------
-- Halaman publik. Tidak mengirim nama, alamat, email, atau id pemilik; tidak juga catatan khusus.
-- Token salah, jenis salah, dan fitur nonaktif menghasilkan jawaban yang sama: null.
-- ---------------------------------------------------------------------------
create or replace function public.public_pet(p_token text, p_link_type text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
      'name', p.pet_name, 'type', p.pet_type, 'breed', p.breed, 'photo_path', p.photo_storage_path,
      'tag_number', p.tag_number, 'phone', c.phone_normalized)
    || case l.link_type
      when 'lost_found' then jsonb_build_object(
        'note', p.lost_found_note, 'temperament', p.temperament, 'microchip', p.microchip_number,
        'message', p.lost_found_custom_message, 'button_label', p.lost_found_button_label, 'gps', p.lost_found_gps_enabled)
      else jsonb_build_object('message', p.passport_whatsapp_message, 'gps', p.passport_gps_enabled) end
    || case when l.link_type = 'lost_found' and not p.show_lost_found_details then '{}'::jsonb
      else jsonb_build_object('bio', jsonb_build_object(
        'birth_date', p.birth_date, 'gender', p.gender, 'color_markings', p.color_markings, 'sterilized', p.sterilized,
        'favorite_food', p.favorite_food, 'character_notes', p.character_notes, 'preferences', p.preferences,
        'vaccinations', (select coalesce(jsonb_agg(jsonb_build_object('name', v.vaccine_name, 'on', v.administered_on, 'next', v.next_due_on)
            order by v.administered_on desc nulls last, v.created_at desc), '[]'::jsonb)
          from public.pet_vaccinations v where v.pet_id = p.id),
        'allergies', (select coalesce(jsonb_agg(jsonb_build_object('allergen', a.allergen, 'reaction', a.reaction, 'severity', a.severity)
            order by a.created_at), '[]'::jsonb)
          from public.pet_allergies a where a.pet_id = p.id),
        'medical', (select coalesce(jsonb_agg(jsonb_build_object('on', m.recorded_on, 'type', m.record_type, 'description', m.description)
            order by m.recorded_on desc nulls last, m.created_at desc), '[]'::jsonb)
          from public.pet_medical_notes m where m.pet_id = p.id),
        'vets', (select coalesce(jsonb_agg(jsonb_build_object('clinic', t.clinic_name, 'vet', t.veterinarian_name, 'phone', t.phone, 'address', t.address)
            order by t.is_primary desc, t.created_at), '[]'::jsonb)
          from public.pet_veterinarian_contacts t where t.pet_id = p.id))) end
  from public.pet_public_links l
  join public.customer_pets p on p.id = l.pet_id
  join public.customers c on c.id = p.customer_id
  where l.permanent_token = p_token and l.link_type = p_link_type and l.is_active
$$;

-- Dipanggil Edge Function process-media setelah foto diproses. Mengembalikan foto lama untuk dihapus.
create or replace function public.pet_set_photo(p_pet_id uuid, p_path text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_old text;
begin
  if p_path !~ '^pet/[0-9a-f-]{36}\.webp$' then
    raise exception 'path foto tidak valid' using errcode = '22023';
  end if;
  select p.photo_storage_path into v_old from public.customer_pets p where p.id = p_pet_id for update;
  if not found then
    raise exception 'anabul tidak ditemukan' using errcode = 'P0002';
  end if;
  update public.customer_pets set photo_storage_path = p_path where id = p_pet_id;
  return v_old;
end
$$;

-- ---------------------------------------------------------------------------
-- Hak panggil
-- ---------------------------------------------------------------------------
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig, p.proname as name from pg_catalog.pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('is_my_customer', 'can_access_pet', 'pet_has_link', 'audit_pet_delete', 'pet_new_token',
        'pet_link_path', 'pet_set_feature', 'pet_rotate_link', 'public_pet', 'pet_set_photo')
  loop
    execute format('revoke all on function %s from public, anon, authenticated, service_role', f.sig);
    if f.name = 'public_pet' then
      execute format('grant execute on function %s to anon, authenticated', f.sig);
    elsif f.name = 'pet_set_photo' then
      execute format('grant execute on function %s to service_role', f.sig);
    elsif f.name not in ('audit_pet_delete', 'pet_new_token', 'pet_link_path') then
      execute format('grant execute on function %s to authenticated', f.sig);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
