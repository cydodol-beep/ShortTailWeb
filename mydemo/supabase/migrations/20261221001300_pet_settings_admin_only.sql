-- Pengaturan Lost & Found dan Anabul Passport hanya boleh diubah admin (izin pets.update).
-- Pelanggan tetap bisa mengubah identitas, kebiasaan, foto, dan riwayat kesehatan anabulnya.
-- Aman dijalankan ulang. Tidak mengubah data yang sudah ada.
begin;

-- Bukan security definer: current_user harus tetap role pemanggil. RPC dan service_role tidak terkena.
create or replace function public.pet_settings_admin_only()
returns trigger
language plpgsql set search_path = ''
as $$
declare
  v_old public.customer_pets;
begin
  if current_user <> 'authenticated' or public.has_admin_permission('pets.update') then
    return new;
  end if;
  if tg_op = 'UPDATE' then
    v_old := old;
  else
    -- Anabul baru dari pelanggan hanya boleh memakai nilai bawaan.
    v_old.show_lost_found_details := false;
    v_old.lost_found_gps_enabled := false;
    v_old.passport_gps_enabled := true;
  end if;
  if (new.lost_found_note, new.temperament, new.microchip_number, new.lost_found_button_label, new.lost_found_custom_message,
      new.show_lost_found_details, new.lost_found_gps_enabled, new.passport_whatsapp_message, new.passport_gps_enabled)
    is distinct from
     (v_old.lost_found_note, v_old.temperament, v_old.microchip_number, v_old.lost_found_button_label, v_old.lost_found_custom_message,
      v_old.show_lost_found_details, v_old.lost_found_gps_enabled, v_old.passport_whatsapp_message, v_old.passport_gps_enabled)
  then
    raise exception 'Pengaturan Lost & Found dan Passport hanya bisa diubah admin.' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.pet_settings_admin_only() from public, anon, authenticated;

drop trigger if exists customer_pets_settings_admin_only on public.customer_pets;
create trigger customer_pets_settings_admin_only before insert or update on public.customer_pets
  for each row execute function public.pet_settings_admin_only();

commit;
