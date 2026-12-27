import type { Customer } from '../types';
import { supabase } from './supabase';
import { normalizePhoneNumber } from './utils';

/** Pemilik anabul dari tautan QR (ID, atau nomor HP pada tag lama). Tanpa login dan tanpa alamat rumah. */
export async function publicPetOwner(ref: string): Promise<Customer | null> {
  const { data, error } = await supabase.rpc('public_pet_owner', { p_ref: ref }, { get: true });
  if (!error) return (data as Customer[])[0] ?? null;

  // Cadangan selama supabase_tutup_baca_migration.sql belum dijalankan; sesudahnya selalu kosong.
  console.warn('Pintu data anabul gagal, memakai jalan lama:', error.message);
  const lama = async (column: 'id' | 'phone', value: string) =>
    (await supabase.from('customers').select('id,name,phone,city,province,pets').eq(column, value).maybeSingle()).data as Customer | null;
  if (ref.includes('-')) return lama('id', ref);
  return (await lama('phone', normalizePhoneNumber(ref))) ?? lama('phone', ref);
}
