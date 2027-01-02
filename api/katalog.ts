// Halaman ringan yang terbaca tanpa menjalankan JavaScript: /produk, /produk/<nama>-<id8>, /tanya-jawab, /sitemap.xml, dan /foto-produk/<id>.webp (alamatnya di vercel.json).
// Isinya sama untuk pembeli dan robot. Berkas ini berdiri sendiri karena dijalankan server Vercel, bukan ikut program toko.
const SITE = 'https://www.shorttail.id', WA = '6287888177362', SHORTTAIL = '5a0e7a11-0000-4000-8000-000000000001'; // merek sendiri
// Alamat dan kunci publik yang sama dengan src/lib/supabase.ts; yang terbaca hanya yang boleh dibaca tamu.
const DB = 'https://gggpkciminardekbmpyk.supabase.co/rest/v1/';
const KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6ImdnZ3BrY2ltaW5hcmRla2JtcHlrIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjQyMzk0MzcsImV4cCI6MjA3OTgxNTQzN30.2mx1CKUBZDnhyNpeZ1JlwDk_OJ7MAwyW_VBVDIBQMKc';

// Rumus judul yang sama dengan src/lib/productTitle.ts; dijaga tests/productTitle.test.ts.
/** Nama kategori di POS yang bukan kata yang dicari orang. Kategori lain dipakai apa adanya. */
const KINDS: Record<string, string> = { Goods: 'Perlengkapan', Perfume: 'Parfum', 'Dental Treats': 'Camilan Gigit', 'Food Topper': 'Topper Makanan', Tag: 'Name Tag' };
const squash = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
const tidy = (text: string) => text.replace(/\(\s*\)/g, '').replace(/\s+/g, ' ').trim();
/** Judul lengkap untuk pembeli, Google, dan AI: nama, jenis barang, dan hewannya. Kata yang sudah ada di nama tidak diulang. */
function fullTitle(name: string, category: string | null | undefined, pets: string[], brand?: string): string {
  const own = tidy(name), base = brand && !squash(own).includes(squash(brand)) ? `${brand} ${own}` : own;
  if (!pets.length || pets.some((pet) => squash(own).includes(squash(pet)))) return base;
  const kind = category ? KINDS[category] ?? category : '', animals = pets.join(' & ');
  return kind && !squash(own).includes(squash(kind)) ? `${base} – ${kind} ${animals}` : `${base} untuk ${animals}`;
}

interface Product { id: string; name: string; description: string | null; category: string | null; base_price: number; stock_quantity: number; has_variants: boolean | null; unit_weight_grams: number | null; updated_at: string; for_pets: string[] | null; brand_id: string | null; category_id: string | null; variants: Variant[]; in_freezer: boolean | null; photo: boolean; soon: boolean; suits: string; brand?: string; title: string }
interface Variant { product_id: string; variant_name: string; price_adjustment: number; stock_quantity: number }
interface Faq { product_id: string | null; question: string; answer: string }

/** Semua baris, per 1000. Galat dilempar supaya dijawab 503, bukan "tidak ditemukan". */
async function rows<T>(path: string): Promise<T[]> {
  const all: T[] = [];
  for (;;) {
    const reply = await fetch(`${DB}${path}&limit=1000&offset=${all.length}`, { headers: { apikey: KEY }, signal: AbortSignal.timeout(8000) });
    // Tabel FAQ belum dibuat.
    if (reply.status === 404 && path.startsWith('product_faqs')) return all;
    if (!reply.ok) throw new Error(`${path.split('?')[0]} ${reply.status}`);
    const part = (await reply.json()) as T[];
    all.push(...part);
    if (part.length < 1000) return all;
  }
}

async function load() {
  const [products, variants, pets, brands, faqs, photoless, tags, categories] = await Promise.all([
    rows<Product>('products?select=id,name,description,category,base_price,stock_quantity,has_variants,unit_weight_grams,updated_at,for_pets,brand_id,category_id,in_freezer&or=(is_active.is.null,is_active.eq.true)&order=name,id'),
    rows<Variant>('product_variants?select=product_id,variant_name,price_adjustment,stock_quantity&order=price_adjustment,id'),
    rows<{ type: string; label: string; is_active: boolean }>('pet_sections?select=type,label,is_active&order=sort_order,type'),
    rows<{ id: string; name: string; is_active: boolean }>('brands?select=id,name,is_active&order=id'),
    rows<Faq>('product_faqs?select=product_id,question,answer&is_published=eq.true&order=sort_order,id'),
    rows<{ id: string }>('products?select=id&or=(main_image_url.is.null,main_image_url.eq.)&order=id'),
    rows<{ product_id: string; variants: Record<string, { addon?: true }> | null }>('product_3d?select=product_id,variants:config->variants&order=product_id'),
    rows<{ id: string; name: string }>('categories?select=id,name&order=id'),
  ]);
  const off = new Set(brands.filter((b) => !b.is_active).map((b) => b.id)), asleep = new Set(pets.filter((p) => !p.is_active).map((p) => p.type)), bare = new Set(photoless.map((p) => p.id));
  const addons = new Map(tags.map((t) => [t.product_id, new Set(Object.entries(t.variants ?? {}).filter(([, v]) => v?.addon).map(([name]) => name))]));
  return {
    faqs,
    products: products.filter((p) => !off.has(p.brand_id ?? '')).map((p) => {
      const category = categories.find((c) => c.id === p.category_id)?.name ?? p.category, brand = brands.find((b) => b.id === p.brand_id)?.name;
      const fits = pets.filter((s) => p.for_pets?.includes(s.type)), awake = fits.filter((s) => s.is_active);
      return {
      ...p, category, brand, photo: !bare.has(p.id), soon: !!p.for_pets?.length && p.for_pets.every((t) => asleep.has(t)),
      // " – ShortTail.id" sudah ada di judul halaman, jadi merek sendiri tidak ditulis lagi.
      title: fullTitle(p.name, category, (awake.length ? awake : fits).map((s) => s.label), p.brand_id === SHORTTAIL ? undefined : brand),
      suits: fits.map((s) => s.label.toLowerCase()).join(' dan '),
      // Tambahan tag 3D (misalnya gantungan) bukan harga produknya.
      variants: p.has_variants ? variants.filter((v) => v.product_id === p.id && !addons.get(p.id)?.has(v.variant_name)) : [],
      };
    }),
  };
}

const esc = (text: unknown) => String(text ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const rupiah = (n: number) => `Rp\u00a0${Math.round(Number(n)).toLocaleString('id-ID')}`;
const pathOf = (p: Product) => `/produk/${[p.name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60).replace(/-$/, ''), p.id.slice(0, 8)].filter(Boolean).join('-')}`;
const photoOf = (p: Product) => `/foto-produk/${p.id}.webp`;
const pricesOf = (p: Product) => (p.variants.length ? p.variants.map((v) => Number(v.price_adjustment)) : [Number(p.base_price)]);
const priceText = (p: Product) => { const all = pricesOf(p), low = Math.min(...all), high = Math.max(...all); return low === high ? rupiah(low) : `${rupiah(low)} – ${rupiah(high)}`; };
const inStock = (p: Product) => (p.variants.length ? p.variants.some((v) => Number(v.stock_quantity) > 0) : Number(p.stock_quantity) > 0);
const status = (p: Product) => (p.soon ? 'Coming Soon' : inStock(p) ? 'Tersedia' : 'Habis');
const faqHtml = (faqs: Faq[]) => faqs.map((f) => `<section><h3>${esc(f.question)}</h3><p class="pre">${esc(f.answer)}</p></section>`).join('');
const ABOUT = 'ShortTail.id adalah toko online camilan, perlengkapan, dan tag nama untuk anabul.';

function page({ title, description, path, body, image, data, hidden }: { title: string; description: string; path: string; body: string; image?: string; data?: object; hidden?: boolean }) {
  return `<!doctype html>
<html lang="id"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title><meta name="description" content="${esc(description)}"><link rel="canonical" href="${SITE}${esc(path)}">${hidden ? '<meta name="robots" content="noindex">' : ''}
<meta property="og:site_name" content="ShortTail.id"><meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${SITE}${esc(path)}">${image ? `<meta property="og:image" content="${SITE}${esc(image)}">` : ''}
${data ? `<script type="application/ld+json">${JSON.stringify(data).replace(/</g, '\\u003c')}</script>` : ''}
<style>
body{margin:0;background:#fbf9f6;color:#262320;font:16px/1.6 system-ui,sans-serif}header,main,footer{max-width:960px;margin:0 auto;padding:16px 20px}
header{display:flex;flex-wrap:wrap;gap:4px 20px;align-items:center}header a,footer a{display:inline-block;padding:10px 0;color:#065f46;font-weight:600}header a:first-child{font-size:1.15rem;text-decoration:none;color:#262320;margin-right:auto}
h1{font-size:clamp(1.5rem,5vw,2.1rem);line-height:1.2;margin:0 0 8px;text-wrap:balance}h2{font-size:1.2rem;margin:32px 0 8px}h3{font-size:1rem;margin:16px 0 2px}p{margin:0 0 12px;max-width:65ch}.pre{white-space:pre-line}
.item{display:grid;gap:24px}@media(min-width:720px){.item{grid-template-columns:1fr 1fr}}.photo{width:100%;height:auto;aspect-ratio:1;object-fit:contain;background:#fff;border:1px solid #e8e0d5;border-radius:16px}
.price{font-size:1.35rem;font-weight:700;color:#047857}.tag{display:inline-block;padding:2px 10px;border-radius:8px;background:#d1fae5;color:#065f46;font-size:.85rem;font-weight:700}.tag.off{background:#ffe4e6;color:#9f1239}.tag.soon{background:#fef3c7;color:#92400e}
.btn{display:inline-block;padding:12px 20px;border-radius:14px;background:#047857;border:1px solid #047857;color:#fff;font-weight:700;text-decoration:none;margin:0 8px 8px 0}.btn.alt{background:#fff;color:#065f46}
table{border-collapse:collapse;width:100%;max-width:440px;margin-bottom:16px}td{padding:8px 8px 8px 0;border-bottom:1px solid #e8e0d5}td+td{text-align:right;white-space:nowrap}
.list{list-style:none;padding:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:16px}.list a{color:inherit;text-decoration:none;font-weight:600;display:block}.list a:hover{text-decoration:underline}.list span{display:block;font-weight:400;font-size:.9rem;color:#5c554d}.list .photo{margin-bottom:6px}
a:focus-visible{outline:3px solid #047857;outline-offset:2px}footer{border-top:1px solid #e8e0d5;margin-top:40px;font-size:.9rem;color:#5c554d}footer a{margin-right:16px}
</style></head><body>
<header><a href="/">ShortTail.id</a><a href="/produk">Semua produk</a><a href="/tanya-jawab">Tanya jawab</a></header>
<main>${body}</main>
<footer><p>${ABOUT}</p><a href="/">Buka toko</a><a href="/kebijakan-privasi.html">Kebijakan Privasi</a></footer>
</body></html>`;
}

const send = (body: BodyInit | null, type: string, seconds: number, code = 200, more = {}) =>
  new Response(body, { status: code, headers: { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': seconds ? `public, max-age=0, s-maxage=${seconds}, stale-while-revalidate=${seconds}` : 'no-store', ...more } });
const html = (text: string, code = 200) => send(text, 'text/html; charset=utf-8', code === 503 ? 0 : 300, code, code === 503 ? { 'Retry-After': '120' } : {});
const missing = () => html(page({ title: 'Tidak ditemukan – ShortTail.id', description: ABOUT, path: '/produk', hidden: true, body: '<h1>Produk ini tidak ditemukan</h1><p>Mungkin sudah tidak dijual.</p><a class="btn" href="/produk">Lihat semua produk</a>' }), 404);

async function photo(id: string, small: boolean) {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return missing();
  const [row] = await rows<{ photo: string | null }>(`products?select=photo:${small ? 'shelf_photo' : 'main_image_url'}&id=eq.${id}&or=(is_active.is.null,is_active.eq.true)`);
  const found = /^data:image\/(webp|jpeg|png);base64,(.+)$/s.exec(row?.photo ?? '');
  // Salinan kecil belum dibuat: pakai foto aslinya.
  if (!found) return small ? photo(id, false) : missing();
  return send(Buffer.from(found[2], 'base64'), `image/${found[1]}`, 86400);
}

function product(p: Product, all: Product[], faqs: Faq[]) {
  const own = faqs.filter((f) => f.product_id === p.id), general = faqs.filter((f) => !f.product_id), path = pathOf(p), prices = pricesOf(p), about = p.description?.trim();
  const facts = [p.suits && `Cocok untuk ${p.suits}`, p.category && `Kategori ${p.category}`, Number(p.unit_weight_grams) > 0 && `Berat ${Number(p.unit_weight_grams).toLocaleString('id-ID')} gram`, p.in_freezer && 'Simpan di freezer'].filter(Boolean).join(' · ');
  const near = all.filter((x) => x.id !== p.id && !x.soon && x.category === p.category).slice(0, 4), offer = { priceCurrency: 'IDR', availability: `https://schema.org/${inStock(p) ? 'InStock' : 'OutOfStock'}`, url: SITE + path };
  return page({
    title: `${p.title} – ShortTail.id`, path, image: p.photo ? photoOf(p) : undefined, hidden: p.soon,
    description: [p.soon ? 'Coming Soon.' : `${priceText(p)}, ${status(p).toLowerCase()}.`, about?.replace(/\s+/g, ' ').slice(0, 120), facts].filter(Boolean).join(' '),
    data: p.soon ? undefined : { '@context': 'https://schema.org', '@type': 'Product', name: p.title, ...(p.brand && { brand: { '@type': 'Brand', name: p.brand } }), ...(about && { description: about }), ...(p.photo && { image: SITE + photoOf(p) }), ...(p.category && { category: p.category }),
      offers: prices.length > 1 ? { '@type': 'AggregateOffer', lowPrice: Math.min(...prices), highPrice: Math.max(...prices), offerCount: prices.length, ...offer } : { '@type': 'Offer', price: prices[0], ...offer } },
    body: `<div class="item"><div>${p.photo ? `<img class="photo" src="${photoOf(p)}" alt="${esc(p.title)}" width="600" height="600">` : ''}</div><div><h1>${esc(p.title)}</h1>
${p.soon ? '' : `<p class="price">${priceText(p)}</p>`}<p><span class="tag${p.soon ? ' soon' : inStock(p) ? '' : ' off'}">${status(p)}</span></p>
${about ? `<p class="pre">${esc(about)}</p>` : ''}<p>${esc(facts)}</p>
${p.variants.length && !p.soon ? `<table>${p.variants.map((v) => `<tr><td>${esc(v.variant_name)}</td><td>${rupiah(v.price_adjustment)}${Number(v.stock_quantity) > 0 ? '' : ' (habis)'}</td></tr>`).join('')}</table>` : ''}
${p.soon ? '' : `<a class="btn" href="/?product=${p.id}">${inStock(p) ? 'Beli di toko' : 'Lihat di toko'}</a>`}<a class="btn alt" href="https://wa.me/${WA}?text=${encodeURIComponent(`Halo kak, saya mau tanya tentang ${p.name}`)}">Tanya WA</a></div></div>
${own.length ? `<h2>Tanya jawab ${esc(p.name)}</h2>${faqHtml(own)}` : ''}${general.length ? `<h2>Tentang belanja di ShortTail</h2>${faqHtml(general)}` : ''}${near.length ? `<h2>Produk lain</h2>${list(near)}` : ''}`,
  });
}
const list = (products: Product[]) => `<ul class="list">${products.map((p) => `<li><a href="${pathOf(p)}">${p.photo ? `<img class="photo" src="${photoOf(p)}?kecil" alt="" loading="lazy" width="240" height="240">` : ''}${esc(p.name)}<span>${priceText(p)} · ${status(p)}</span></a></li>`).join('')}</ul>`;

export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url, SITE), kind = url.searchParams.get('jenis'), key = url.searchParams.get('kunci') ?? '';
  try {
    if (kind === 'foto') return await photo(key.replace(/\.webp$/, ''), url.searchParams.has('kecil'));
    const { products, faqs } = await load(), sold = products.filter((p) => !p.soon);
    if (kind === 'sitemap') {
      const line = (path: string, at?: string) => `<url><loc>${SITE}${path}</loc>${at ? `<lastmod>${at.slice(0, 10)}</lastmod>` : ''}</url>`;
      return send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${['/', '/produk', '/tanya-jawab', '/kebijakan-privasi.html'].map((p) => line(p)).join('')}${sold.map((p) => line(pathOf(p), p.updated_at)).join('')}</urlset>`, 'application/xml; charset=utf-8', 3600);
    }
    if (kind === 'faq') {
      const general = faqs.filter((f) => !f.product_id);
      return html(page({ title: 'Tanya jawab – ShortTail.id', description: 'Jawaban untuk pertanyaan yang sering diajukan tentang belanja di ShortTail.id.', path: '/tanya-jawab', hidden: !general.length,
        body: `<h1>Tanya jawab</h1>${faqHtml(general) || '<p>Belum ada tanya jawab di sini.</p>'}<h2>Masih ada pertanyaan?</h2><a class="btn" href="https://wa.me/${WA}">Tanya WA</a>` }));
    }
    if (kind === 'produk') {
      const id = key.slice(-8).toLowerCase(), found = /^[0-9a-f]{8}$/.test(id) && products.find((p) => p.id.startsWith(id));
      if (!found) return missing();
      const path = pathOf(found);
      return `/produk/${key}` === path ? html(product(found, products, faqs)) : send(null, 'text/plain', 300, 308, { Location: path });
    }
    const groups = [...new Set(sold.map((p) => p.category ?? 'Lainnya'))].sort();
    return html(page({ title: 'Semua produk – ShortTail.id', description: `${ABOUT} Lihat ${sold.length} produk beserta harganya.`, path: '/produk', body: `<h1>Semua produk ShortTail</h1><p>${sold.length} produk untuk anabul, dengan harga terbaru.</p>${groups.map((g) => `<h2>${esc(g)}</h2>${list(sold.filter((p) => (p.category ?? 'Lainnya') === g))}`).join('')}` }));
  } catch (error) {
    console.error('katalog:', error);
    return html(page({ title: 'Coba lagi sebentar – ShortTail.id', description: ABOUT, path: '/produk', hidden: true, body: '<h1>Halaman ini sedang tidak bisa dimuat</h1><p>Coba lagi beberapa menit lagi.</p><a class="btn" href="/">Buka toko</a>' }), 503);
  }
}
/** Sebagian robot dan pratinjau tautan bertanya dulu tanpa meminta isinya; tanpa ini dijawab 405. */
export const HEAD = async (request: Request): Promise<Response> => new Response(null, await GET(request));
