// Uji proxy keranjang Vercel (api/cart.ts) tanpa jaringan: fetch ke Supabase diganti tiruan.
// Jalankan: node scripts/cart-proxy-test.mjs
const SECRET = 'k'.repeat(40);
let pass = 0, fail = 0;
const ok = (cond, label) => { if (cond) pass++; else { fail++; console.log('FAIL', label); } };

let calls = [];
let upstream = () => new Response('{"cart":{}}', { status: 200, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'Set-Cookie': '__Host-st_visitor=abc; Path=/; HttpOnly; Secure', 'X-Internal': 'rahasia' } });
globalThis.fetch = async (url, init) => { calls.push({ url: String(url), init }); return upstream(); };

const req = (headers = {}, method = 'POST', body = '{"action":"get"}') =>
  new Request('https://www.shorttail.id/api/cart', { method, headers: { 'Content-Type': 'application/json', ...headers }, body: method === 'POST' ? body : undefined });

try {
  process.env.VITE_SUPABASE_URL = 'https://contoh.supabase.co/';
  process.env.CART_PROXY_SECRET = SECRET;
  const mod = await import('../api/cart.ts');

  // 1. Meneruskan ke fungsi guest-cart dengan IP pengunjung dan kunci proxy.
  calls = [];
  const r1 = await mod.POST(req({ 'x-real-ip': '198.51.100.9', 'x-forwarded-for': '198.51.100.9, 10.0.0.1', Cookie: '__Host-st_visitor=' + 'a'.repeat(64), Authorization: 'Bearer jwt-pelanggan' }));
  const h = new Headers(calls[0]?.init?.headers);
  ok(calls.length === 1, 'memanggil Supabase sekali');
  ok(calls[0]?.url === 'https://contoh.supabase.co/functions/v1/guest-cart', 'URL fungsi benar: ' + calls[0]?.url);
  ok(calls[0]?.init?.method === 'POST', 'metode POST');
  ok(h.get('x-shorttail-client-ip') === '198.51.100.9', 'IP pengunjung diteruskan');
  ok(h.get('x-shorttail-proxy-key') === SECRET, 'kunci proxy dikirim');
  ok(h.get('cookie') === '__Host-st_visitor=' + 'a'.repeat(64), 'cookie diteruskan');
  ok(h.get('authorization') === 'Bearer jwt-pelanggan', 'Authorization diteruskan');
  ok(h.get('content-type') === 'application/json', 'Content-Type diteruskan');
  ok(!h.has('x-forwarded-for') && !h.has('x-real-ip'), 'header IP asli tidak ikut diteruskan');
  ok(calls[0]?.init?.body === '{"action":"get"}', 'isi permintaan diteruskan');
  ok(r1.status === 200, 'status diteruskan');
  ok(r1.headers.get('set-cookie')?.startsWith('__Host-st_visitor=abc'), 'Set-Cookie diteruskan');
  ok(r1.headers.get('cache-control') === 'no-store', 'Cache-Control diteruskan');
  ok(!r1.headers.has('x-internal'), 'header lain dari Supabase tidak diteruskan');
  ok((await r1.text()) === '{"cart":{}}', 'isi jawaban diteruskan');

  // 2. Tanpa x-real-ip: pakai nilai pertama x-forwarded-for.
  calls = [];
  await mod.POST(req({ 'x-forwarded-for': '203.0.113.5, 10.0.0.1' }));
  ok(new Headers(calls[0]?.init?.headers).get('x-shorttail-client-ip') === '203.0.113.5', 'IP dari x-forwarded-for');

  // 3. Status 429 dan error dari fungsi tetap sampai ke browser.
  upstream = () => new Response('{"error":"sibuk","code":"CT429"}', { status: 429, headers: { 'Content-Type': 'application/json' } });
  const r3 = await mod.POST(req({ 'x-real-ip': '198.51.100.9' }));
  ok(r3.status === 429, '429 diteruskan');
  ok((await r3.json()).code === 'CT429', 'kode error diteruskan');

  // 4. Selain POST ditolak tanpa memanggil Supabase.
  calls = [];
  const r4 = await mod.GET(req({}, 'GET'));
  ok(r4.status === 405 && calls.length === 0, 'GET ditolak 405');

  // 5. Kunci proxy belum diisi: keranjang tetap jalan, hanya tanpa kunci dan IP.
  delete process.env.CART_PROXY_SECRET;
  upstream = () => new Response('{"cart":{}}', { status: 200, headers: { 'Content-Type': 'application/json' } });
  calls = [];
  const origError = console.error; let logged = 0; console.error = () => { logged++; };
  const r5 = await mod.POST(req({ 'x-real-ip': '198.51.100.9' }));
  console.error = origError;
  const h5 = new Headers(calls[0]?.init?.headers);
  ok(r5.status === 200, 'tanpa kunci tetap 200');
  ok(!h5.has('x-shorttail-proxy-key') && !h5.has('x-shorttail-client-ip'), 'tanpa kunci: tidak mengirim kunci dan IP');
  ok(logged > 0, 'tanpa kunci: dicatat di log');

  // 6. Kunci terlalu pendek dianggap tidak diisi.
  process.env.CART_PROXY_SECRET = 'pendek';
  calls = [];
  console.error = () => {};
  await mod.POST(req({ 'x-real-ip': '198.51.100.9' }));
  console.error = origError;
  ok(!new Headers(calls[0]?.init?.headers).has('x-shorttail-proxy-key'), 'kunci pendek tidak dikirim');

  // 7. URL Supabase tidak ada: 500 tanpa memanggil apa pun.
  process.env.CART_PROXY_SECRET = SECRET;
  delete process.env.VITE_SUPABASE_URL;
  calls = [];
  console.error = () => {};
  const r7 = await mod.POST(req());
  console.error = origError;
  ok(r7.status === 500 && calls.length === 0, 'tanpa URL Supabase: 500');

  // 8. Supabase tidak terjangkau: 502 dengan pesan.
  process.env.VITE_SUPABASE_URL = 'https://contoh.supabase.co';
  globalThis.fetch = async () => { throw new Error('jaringan putus'); };
  console.error = () => {};
  const r8 = await mod.POST(req());
  console.error = origError;
  ok(r8.status === 502 && typeof (await r8.json()).error === 'string', 'Supabase putus: 502');
} catch (e) {
  fail++;
  console.log('ERROR', e?.message ?? e);
}
console.log(`${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
