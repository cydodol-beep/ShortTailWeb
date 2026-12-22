-- Fase 10 lanjutan: satu tautan permanen per anabul, dengan satu fitur aktif (Lost & Found ATAU Passport).
-- Permintaan pemilik 2026-12-22. Fitur bisa diganti kapan saja tanpa mengganti tautan, jadi tag tidak dicetak ulang.
--
-- Data lama: anabul yang punya dua tautan dijadikan satu. Tautan yang dipertahankan: yang aktif, Lost & Found lebih dulu.
-- Token tautan lainnya disimpan di pet_link_aliases dan tetap membuka halaman anabul yang sama, jadi QR yang sudah
-- tercetak tidak mati. Semua path menjadi /t/<token>; QR lama /p/<token> tetap terbuka karena token dicari tanpa jenis.
-- Aman dijalankan ulang.

create table if not exists public.pet_link_aliases (
  permanent_token text primary key check (permanent_token ~ '^[A-Za-z0-9_-]{22}$'),
  pet_id uuid not null references public.customer_pets(id) on delete cascade,
  created_at timestamptz not null default now()
);
create index if not exists idx_pet_link_aliases_pet on public.pet_link_aliases(pet_id);
alter table public.pet_link_aliases enable row level security;
revoke all on public.pet_link_aliases from anon, authenticated;

-- Satukan tautan ganda.
with ranked as (
  select l.id, l.pet_id, l.permanent_token,
    row_number() over (partition by l.pet_id order by l.is_active desc, (l.link_type = 'lost_found') desc, l.created_at, l.id) as rn
  from public.pet_public_links l
), moved as (
  insert into public.pet_link_aliases (permanent_token, pet_id)
  select r.permanent_token, r.pet_id from ranked r where r.rn > 1
  on conflict (permanent_token) do nothing
  returning permanent_token
)
delete from public.pet_public_links l using ranked r where l.id = r.id and r.rn > 1;

update public.pet_public_links set public_path = '/t/' || permanent_token where public_path <> '/t/' || permanent_token;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'pet_public_links_one_per_pet') then
    alter table public.pet_public_links add constraint pet_public_links_one_per_pet unique (pet_id);
  end if;
end $$;

-- Satu bentuk path untuk semua fitur. Parameter jenis tetap ada agar pemanggil lama tidak rusak.
create or replace function public.pet_link_path(p_link_type text, p_token text)
returns text
language sql immutable set search_path = ''
as $$
  select '/t/' || p_token
$$;

-- Mengaktifkan satu fitur otomatis menggantikan fitur lain; token tidak berubah.
create or replace function public.pet_set_feature(p_pet_id uuid, p_link_type text, p_active boolean)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := public.order_require_permission('pets.manage_links');
  v_link public.pet_public_links%rowtype;
  v_token text;
begin
  if p_link_type is null or p_link_type not in ('lost_found', 'passport') or p_active is null then
    raise exception 'jenis fitur tidak dikenal' using errcode = '22023';
  end if;
  perform 1 from public.customer_pets p where p.id = p_pet_id for update;
  if not found then
    raise exception 'anabul tidak ditemukan' using errcode = 'P0002';
  end if;
  select * into v_link from public.pet_public_links l where l.pet_id = p_pet_id;

  if p_active then
    if v_link.id is null then
      v_token := public.pet_new_token();
      insert into public.pet_public_links (pet_id, link_type, permanent_token, public_path)
      values (p_pet_id, p_link_type, v_token, public.pet_link_path(p_link_type, v_token));
    elsif v_link.link_type = p_link_type and v_link.is_active then
      return;
    else
      update public.pet_public_links set link_type = p_link_type, is_active = true where id = v_link.id;
    end if;
  else
    -- Mematikan fitur yang sedang tidak aktif tidak mengubah apa pun.
    if v_link.id is null or v_link.link_type <> p_link_type or not v_link.is_active then
      return;
    end if;
    update public.pet_public_links set is_active = false where id = v_link.id;
  end if;

  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, case when p_active then 'pet_link.activated' else 'pet_link.deactivated' end,
    'customer_pets', p_pet_id::text,
    'jenis=' || p_link_type || case when p_active and v_link.id is not null and v_link.link_type <> p_link_type
      then ', sebelumnya=' || v_link.link_type else '' end);
end
$$;

-- Mengganti token mematikan semua tag yang sudah tercetak, termasuk tautan lama yang dialihkan.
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
  where pet_id = p_pet_id;
  if not found then
    raise exception 'tautan belum pernah dibuat' using errcode = 'P0002';
  end if;
  delete from public.pet_link_aliases where pet_id = p_pet_id;
  insert into public.admin_audit_logs (actor_user_id, action, entity_type, entity_id, details)
  values (v_actor, 'pet_link.rotated', 'customer_pets', p_pet_id::text, format('alasan=%s', left(btrim(p_reason), 300)));
end
$$;

-- Halaman publik mengikuti fitur yang sedang aktif, apa pun jenis di alamatnya (/t atau /p).
-- p_link_type tidak dipakai lagi; tetap ada agar aplikasi versi lama masih bisa memanggil.
-- Token salah, token alias tanpa tautan, dan fitur nonaktif menghasilkan jawaban yang sama: null.
create or replace function public.public_pet(p_token text, p_link_type text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
      'feature', l.link_type,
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
  where l.is_active
    and (l.permanent_token = p_token
      or l.pet_id = (select a.pet_id from public.pet_link_aliases a where a.permanent_token = p_token))
$$;

revoke all on function public.pet_link_path(text, text) from public, anon, authenticated, service_role;
revoke all on function public.pet_set_feature(uuid, text, boolean) from public, anon, authenticated, service_role;
revoke all on function public.pet_rotate_link(uuid, text, text) from public, anon, authenticated, service_role;
revoke all on function public.public_pet(text, text) from public, anon, authenticated, service_role;
grant execute on function public.pet_set_feature(uuid, text, boolean) to authenticated;
grant execute on function public.pet_rotate_link(uuid, text, text) to authenticated;
grant execute on function public.public_pet(text, text) to anon, authenticated;

notify pgrst, 'reload schema';
