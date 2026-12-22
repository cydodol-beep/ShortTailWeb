// Uji header keamanan di vercel.json, dengan aturan pencocokan seperti Vercel
// (semua aturan yang cocok dipakai berurutan; nama header yang sama ditimpa aturan berikutnya).
// Jalankan: node scripts/vercel-headers-test.mjs
import { readFileSync } from 'node:fs';

const cfg = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
let pass = 0, fail = 0;
const ok = (c, l) => { if (c) pass++; else { fail++; console.log('FAIL', l); } };

const toRegex = (source) =>
  new RegExp('^' + source.replace(/\/\(\.\*\)/g, '(?:/.*)?').replace(/:([a-z]+)/gi, '[^/]+') + '$');
function headersFor(path) {
  const out = {};
  for (const rule of cfg.headers ?? []) if (toRegex(rule.source).test(path)) for (const h of rule.headers) out[h.key.toLowerCase()] = h.value;
  return out;
}
const directives = (csp) => Object.fromEntries((csp ?? '').split(';').map((d) => d.trim()).filter(Boolean).map((d) => { const [k, ...v] = d.split(/\s+/); return [k, v]; }));

for (const path of ['/mydemo/', '/mydemo/admin/kasir', '/mydemo/pet', '/mydemo/p/abc', '/mydemo/t/abc', '/mydemo/api/cart', '/mydemo/assets/x.js']) {
  const h = headersFor(path);
  ok(h['x-content-type-options'] === 'nosniff', `${path}: nosniff`);
  ok(h['x-frame-options'] === 'SAMEORIGIN', `${path}: X-Frame-Options`);
  ok(typeof h['permissions-policy'] === 'string' && /camera=\(\)/.test(h['permissions-policy']) && /geolocation=\(self\)/.test(h['permissions-policy']), `${path}: Permissions-Policy (GPS tetap boleh untuk situs sendiri)`);
  const csp = directives(h['content-security-policy']);
  ok(csp['default-src']?.join(' ') === "'self'", `${path}: default-src 'self'`);
  ok(csp['script-src']?.join(' ') === "'self'", `${path}: script-src hanya 'self' (tanpa unsafe-inline/eval)`);
  ok(csp['frame-ancestors']?.join(' ') === "'self'", `${path}: frame-ancestors 'self'`);
  ok(csp['object-src']?.join(' ') === "'none'", `${path}: object-src 'none'`);
  ok(csp['base-uri']?.join(' ') === "'self'", `${path}: base-uri 'self'`);
  ok(csp['form-action']?.join(' ') === "'self'", `${path}: form-action 'self'`);
  ok(['https://*.supabase.co', 'https://fonts.googleapis.com', 'https://fonts.gstatic.com'].every((s) => csp['connect-src']?.includes(s)), `${path}: connect-src Supabase + font (html-to-image mengunduh font)`);
  ok(csp['style-src']?.includes('https://fonts.googleapis.com'), `${path}: style-src Google Fonts`);
  ok(csp['font-src']?.includes('https://fonts.gstatic.com'), `${path}: font-src gstatic`);
  ok(['data:', 'blob:', 'https:'].every((s) => csp['img-src']?.includes(s)), `${path}: img-src data/blob/https`);
  ok(h['x-robots-tag'] === 'noindex, nofollow', `${path}: noindex demo tetap ada`);
}
for (const path of ['/mydemo/', '/mydemo/admin/kasir']) ok(headersFor(path)['referrer-policy'] === 'strict-origin-when-cross-origin', `${path}: Referrer-Policy global`);
for (const path of ['/mydemo/p/abc', '/mydemo/t/abc']) ok(headersFor(path)['referrer-policy'] === 'no-referrer', `${path}: halaman QR tetap no-referrer`);

console.log(`${pass} lulus, ${fail} gagal`);
process.exit(fail ? 1 : 0);
