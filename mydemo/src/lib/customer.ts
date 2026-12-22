import { useCallback, useEffect, useState } from 'react';
import { supabase } from './supabase';
import { appPath } from '../seo/site';

// Akun dan profil pelanggan. Aturan dan izin ada di database (migrasi 1100).

export interface Profile {
  id: string;
  name: string;
  phone: string | null;
  address: string | null;
  province: string | null;
  city: string | null;
  postcode: string | null;
}
export interface MyOrder {
  id: string;
  order_number: string;
  created_at: string;
  status: string;
  item_count: number;
  total: number;
  remaining: number;
}
export interface ShippingOption {
  method_id: string;
  method_name: string;
  province_code: string;
  province_name: string;
  city_code: string | null;
  city_name: string | null;
}

export const PROVINCES = [
  'Aceh', 'Bali', 'Banten', 'Bengkulu', 'DI Yogyakarta', 'DKI Jakarta', 'Gorontalo', 'Jambi', 'Jawa Barat', 'Jawa Tengah',
  'Jawa Timur', 'Kalimantan Barat', 'Kalimantan Selatan', 'Kalimantan Tengah', 'Kalimantan Timur', 'Kalimantan Utara',
  'Kepulauan Bangka Belitung', 'Kepulauan Riau', 'Lampung', 'Maluku', 'Maluku Utara', 'Nusa Tenggara Barat', 'Nusa Tenggara Timur',
  'Papua', 'Papua Barat', 'Papua Barat Daya', 'Papua Pegunungan', 'Papua Selatan', 'Papua Tengah', 'Riau', 'Sulawesi Barat',
  'Sulawesi Selatan', 'Sulawesi Tengah', 'Sulawesi Tenggara', 'Sulawesi Utara', 'Sumatera Barat', 'Sumatera Selatan', 'Sumatera Utara',
];

const NETWORK = 'Server belum bisa dihubungi. Periksa koneksi internet, lalu coba lagi.';

/** Pesan database berkode CT… memang ditulis untuk pelanggan. Yang lain tidak ditampilkan apa adanya. */
export function customerMessage(error: { code?: string; message: string }): string {
  if (error.code?.startsWith('CT')) return error.message;
  return error.code ? 'Terjadi kesalahan di server. Coba lagi sebentar lagi.' : NETWORK;
}

export const isComplete = (p: Profile | null): p is Profile => Boolean(p && p.name && p.phone && p.address && p.province && p.city);

export function useProfile(userId: string | null) {
  const [state, setState] = useState<{ userId: string | null; profile: Profile | null; error: string | null }>({ userId: null, profile: null, error: null });
  const reload = useCallback(async () => {
    if (!supabase || !userId) return;
    // Disaring per akun juga di sini: admin yang belanja boleh membaca semua pelanggan.
    const { data, error } = await supabase.from('customers').select('id,name,phone,address,province,city,postcode').eq('auth_user_id', userId).limit(1);
    setState({ userId, profile: (data?.[0] as Profile | undefined) ?? null, error: error ? customerMessage(error) : null });
  }, [userId]);
  useEffect(() => {
    void reload();
  }, [reload]);
  // Data akun sebelumnya tidak pernah tampil untuk akun yang baru masuk.
  const current = state.userId === userId;
  return { profile: current ? state.profile : null, error: current ? state.error : null, loading: userId !== null && !current, reload };
}

export async function saveProfile(form: { name: string; phone: string; address: string; province: string; city: string; postcode: string }): Promise<string | null> {
  if (!supabase) return NETWORK;
  const { error } = await supabase.rpc('save_my_profile', {
    p_name: form.name,
    p_phone: form.phone,
    p_address: form.address,
    p_province: form.province,
    p_city: form.city,
    p_postcode: form.postcode || null,
  });
  return error ? customerMessage(error) : null;
}

// --- Login -------------------------------------------------------------------------------

const AUTH_ERRORS: Record<string, string> = {
  invalid_credentials: 'Email atau kata sandi salah.',
  email_not_confirmed: 'Email belum dikonfirmasi. Buka tautan yang kami kirim ke email Anda.',
  user_already_exists: 'Email ini sudah terdaftar. Silakan masuk.',
  email_exists: 'Email ini sudah terdaftar. Silakan masuk.',
  weak_password: 'Kata sandi terlalu lemah. Pakai minimal 8 karakter yang sulit ditebak.',
  same_password: 'Kata sandi baru harus berbeda dari yang lama.',
  email_address_invalid: 'Alamat email tidak valid.',
  over_email_send_rate_limit: 'Terlalu banyak email dikirim. Coba lagi nanti.',
  over_request_rate_limit: 'Terlalu banyak percobaan. Coba lagi beberapa menit lagi.',
  signup_disabled: 'Pendaftaran sedang ditutup.',
};
const authMessage = (e: { code?: string }) => AUTH_ERRORS[e.code ?? ''] ?? 'Belum berhasil. Periksa koneksi internet, lalu coba lagi.';

/** Tujuan setelah kembali dari email atau Google: path ("/anabul") atau parameter toko ("akun=1"). */
const returnTo = (next: string) => window.location.origin + appPath(next.startsWith('/') ? next : `/?${next}`);

export async function signUp(email: string, password: string, next: string): Promise<{ error: string | null; needsEmail: boolean }> {
  if (!supabase) return { error: NETWORK, needsEmail: false };
  const { data, error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: returnTo(next) } });
  return { error: error ? authMessage(error) : null, needsEmail: !error && !data.session };
}

export async function signInEmail(email: string, password: string): Promise<string | null> {
  if (!supabase) return NETWORK;
  const { error } = await supabase.auth.signInWithPassword({ email, password });
  return error ? authMessage(error) : null;
}

export async function signInGoogle(next: string): Promise<string | null> {
  if (!supabase) return NETWORK;
  const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: returnTo(next) } });
  return error ? authMessage(error) : null;
}

export async function sendReset(email: string): Promise<string | null> {
  if (!supabase) return NETWORK;
  const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: returnTo('akun=sandi') });
  return error ? authMessage(error) : null;
}

export async function changePassword(password: string): Promise<string | null> {
  if (!supabase) return NETWORK;
  const { error } = await supabase.auth.updateUser({ password });
  return error ? authMessage(error) : null;
}

/** Supabase mengembalikan kegagalan Google atau tautan email lewat parameter alamat. */
export function authReturnError(): string | null {
  return /[?&#]error(_code|_description)?=/.test(window.location.search + window.location.hash)
    ? 'Belum berhasil masuk, atau tautannya sudah tidak berlaku. Silakan coba lagi.'
    : null;
}

/** Tombol Google hanya tampil jika sudah diaktifkan di Supabase. */
export async function googleEnabled(): Promise<boolean> {
  try {
    const res = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/auth/v1/settings`, { headers: { apikey: import.meta.env.VITE_SUPABASE_ANON_KEY } });
    const data = (await res.json()) as { external?: { google?: boolean } };
    return data.external?.google === true;
  } catch {
    return false;
  }
}
