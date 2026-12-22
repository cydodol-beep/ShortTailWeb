// Fungsi Vercel: proxy keranjang tamu ke Edge Function Supabase `guest-cart`.
// Rewrite biasa ke Supabase tidak membawa IP asli pengunjung, sehingga batas keranjang baru per IP
// tidak bekerja. Fungsi Vercel selalu menerima IP pengunjung di x-real-ip / x-forwarded-for (ditimpa
// Vercel, tidak bisa dipalsukan browser), lalu meneruskannya bersama kunci rahasia bersama.
// Supabase hanya mempercayai IP ini bila kuncinya cocok (CART_PROXY_SECRET di Vercel dan Supabase).

const PASS_REQUEST = ['content-type', 'cookie', 'authorization'];
const PASS_RESPONSE = ['content-type', 'cache-control', 'set-cookie'];

const json = (body: unknown, status: number) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });

export async function POST(request: Request): Promise<Response> {
  const base = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/+$/, '');
  if (!base) {
    console.error('cart proxy: SUPABASE_URL / VITE_SUPABASE_URL belum diisi');
    return json({ error: 'Keranjang belum bisa dipakai. Coba lagi nanti.' }, 500);
  }

  const headers = new Headers();
  for (const name of PASS_REQUEST) {
    const value = request.headers.get(name);
    if (value) headers.set(name, value);
  }

  const secret = process.env.CART_PROXY_SECRET ?? '';
  if (secret.length >= 32) {
    const ip = (request.headers.get('x-real-ip') || (request.headers.get('x-forwarded-for') ?? '').split(',')[0]).trim();
    headers.set('x-shorttail-proxy-key', secret);
    if (ip && ip.length <= 64) headers.set('x-shorttail-client-ip', ip);
  } else {
    // Keranjang tetap jalan; hanya batas per IP yang tidak aktif sampai kuncinya diisi.
    console.error('cart proxy: CART_PROXY_SECRET belum diisi (minimal 32 karakter)');
  }

  let upstream: Response;
  try {
    upstream = await fetch(`${base}/functions/v1/guest-cart`, { method: 'POST', headers, body: await request.text() });
  } catch (error) {
    console.error('cart proxy: Supabase tidak terjangkau', error);
    return json({ error: 'Keranjang sedang tidak bisa dihubungi. Coba lagi sebentar.' }, 502);
  }

  const out = new Headers();
  for (const name of PASS_RESPONSE) {
    const value = upstream.headers.get(name);
    if (value) out.set(name, value);
  }
  return new Response(await upstream.text(), { status: upstream.status, headers: out });
}

export function GET(): Response {
  return json({ error: 'Metode tidak didukung.' }, 405);
}
