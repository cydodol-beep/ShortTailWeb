import { useCallback, useEffect, useRef, useState } from 'react';
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase';
import { Customer } from '../types';

export const GOOGLE_LOGIN_ERROR = 'Login Google gagal. Coba lagi.';

// Google selalu mengembalikan ke halaman depan. Halaman asal (misalnya ?product=) dipasang lagi sebelum App membaca alamat.
const RETURN_KEY = 'shorttail_login_return';
function restoreReturnQuery() {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (!['code', 'error', 'error_code'].some((key) => url.searchParams.has(key))) return;
  try {
    new URLSearchParams(sessionStorage.getItem(RETURN_KEY) ?? '').forEach((value, key) => url.searchParams.set(key, value));
    sessionStorage.removeItem(RETURN_KEY);
  } catch {
    return; // penyimpanan diblokir: tetap di halaman depan
  }
  window.history.replaceState(null, '', url);
}
restoreReturnQuery();

// Error sepulang dari Google. Dibaca sekali saat aplikasi dibuka, lalu dibersihkan dari alamat.
function takeGoogleError(): boolean {
  if (typeof window === 'undefined') return false;
  const url = new URL(window.location.href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const failed = [url.searchParams, hash].some((p) => p.has('error') || p.has('error_code'));
  if (failed) {
    ['error', 'error_code', 'error_description'].forEach((key) => url.searchParams.delete(key));
    if (hash.has('error') || hash.has('error_code')) url.hash = '';
    window.history.replaceState(null, '', url);
  }
  return failed;
}
let googleLoginFailed = takeGoogleError();

// Kode yang masih ada di alamat tanpa sesi = gagal ditukar; Supabase menghapusnya bila berhasil.
function takeUnusedCode(): boolean {
  const url = new URL(window.location.href);
  if (!url.searchParams.has('code')) return false;
  url.searchParams.delete('code');
  window.history.replaceState(null, '', url);
  return true;
}

// Terpisah dari `supabase`: penjaga POS menolak checkout dari sesi login non-admin. Data pelanggan disimpan lewat sesi ini.
const STORAGE_KEY = 'shorttail-customer-auth';
export const customerAuth = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { flowType: 'pkce', storageKey: STORAGE_KEY },
});

/** Perangkat ini menyimpan login pelanggan. Untuk halaman publik yang tidak memuat sesinya. */
export function hasSavedLogin(): boolean {
  try {
    return !!localStorage.getItem(STORAGE_KEY);
  } catch {
    return false; // penyimpanan diblokir: dianggap tamu
  }
}

/** Tanpa sesi yang sah, database menolak simpan dengan 42501 atau PGRST30x. */
export const saveError = (error: { code?: string; message: string }) =>
  /^(42501|PGRST30)/.test(error.code ?? '') ? 'Sesi login berakhir. Muat ulang halaman lalu login lagi.' : error.message;

/** Mengalihkan ke Google. False bila gagal dimulai. */
export async function signInWithGoogle(): Promise<boolean> {
  try {
    sessionStorage.setItem(RETURN_KEY, window.location.search);
  } catch {
    // penyimpanan diblokir: sepulang login kembali ke halaman depan
  }
  const { error } = await customerAuth.auth.signInWithOAuth({
    provider: 'google',
    options: {
      redirectTo: `${window.location.origin}/`,
      queryParams: { prompt: 'select_account' }, // perangkat bersama: selalu pilih akun
    },
  });
  return !error;
}

/** Nama dan alamatnya sudah disamarkan database; data aslinya baru datang setelah ditautkan. */
export async function findCustomers(phone: string): Promise<Customer[]> {
  const { data, error } = await customerAuth.rpc('customer_match', { p_phone: phone });
  if (error) throw error;
  return (data as Customer[]).map((c) => ({ ...c, phone }));
}

/** Anabul yang baru tersimpan di perangkat tidak hilang saat data segar dari database belum memuatnya. */
export function keepLocalPets(fresh: Customer, local: Customer | null): Customer {
  return !fresh.pets?.length && local?.id === fresh.id && local.pets?.length
    ? { ...fresh, pets: local.pets }
    : fresh;
}

interface SessionState {
  status: 'loading' | 'signed_out' | 'unlinked' | 'linked' | 'error';
  email: string | null;
  customer: Customer | null;
}

export interface CustomerSession extends SessionState {
  link: (customer: Customer) => Promise<Customer>;
  signOut: () => Promise<void>;
}

const SIGNED_OUT: SessionState = { status: 'signed_out', email: null, customer: null };

export function useCustomerSession(enabled: boolean): CustomerSession {
  const [state, setState] = useState<SessionState>(enabled ? { ...SIGNED_OUT, status: 'loading' } : SIGNED_OUT);
  const latest = useRef(0); // jawaban yang datang setelah logout atau penautan diabaikan

  useEffect(() => {
    if (!enabled) return;
    const run = ++latest.current;
    const load = async (): Promise<SessionState> => {
      const { data: { session }, error: sessionError } = await customerAuth.auth.getSession();
      if (googleLoginFailed || (!session && takeUnusedCode())) {
        googleLoginFailed = false;
        alert(GOOGLE_LOGIN_ERROR);
      }
      if (sessionError) return { ...SIGNED_OUT, status: 'error' };
      if (!session) return SIGNED_OUT;
      const email = session.user.email ?? '';
      const { data, error } = await customerAuth.rpc('my_customer');
      if (error) return { status: 'error', email, customer: null };
      const customer = (data as Customer[])[0] ?? null;
      return { status: customer ? 'linked' : 'unlinked', email, customer };
    };
    const apply = (next: SessionState) => {
      if (run === latest.current) setState(next);
    };
    const failed: SessionState = { ...SIGNED_OUT, status: 'error' };
    // Jaringan macet: jangan menahan pembeli. Jawaban yang datang terlambat tetap dipakai.
    const timer = setTimeout(() => apply(failed), 10_000);
    void load().catch(() => failed).then((next) => {
      clearTimeout(timer);
      apply(next);
    });
    // SIGNED_IN sengaja tidak dipakai: Supabase mengirimnya setiap kali tab dibuka lagi.
    const { data: { subscription } } = customerAuth.auth.onAuthStateChange((event) => {
      if (event !== 'SIGNED_OUT') return;
      latest.current++;
      setState(SIGNED_OUT);
    });
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, [enabled]);

  const link = useCallback(async (customer: Customer) => {
    const { data, error } = await customerAuth.rpc('link_customer', {
      p_customer: customer.id,
      p_phone: customer.phone,
    });
    if (error) throw error;
    const linked = (data as Customer[])[0];
    latest.current++;
    setState((prev) => ({ ...prev, status: 'linked', customer: linked }));
    return linked;
  }, []);

  const signOut = useCallback(async () => {
    latest.current++; // membatalkan my_customer yang masih dimuat
    setState(SIGNED_OUT);
    // Dihapus sendiri lebih dulu: signOut bisa menunggu jaringan sebelum menghapus sesi di perangkat.
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // penyimpanan diblokir: tidak ada sesi yang tersimpan
    }
    await customerAuth.auth.signOut({ scope: 'local' });
  }, []);

  return { ...state, link, signOut };
}
