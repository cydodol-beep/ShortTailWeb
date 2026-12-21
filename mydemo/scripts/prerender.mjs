// Membuat HTML statis untuk rute publik agar mesin pencari dan AI membaca konten
// tanpa menjalankan JavaScript. Dipanggil setelah vite build dan build SSR.
import { promises as fs } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const root = process.cwd();
const distDir = path.join(root, 'dist');

// Rute publik saja. Admin tidak di-prerender karena bersifat privat.
const base = process.env.VITE_BASE_PATH ?? '';
const publicRoutes = ['/', '/pet', '/reseller'];

const template = await fs.readFile(path.join(distDir, 'index.html'), 'utf8');
const { render } = await import(pathToFileURL(path.join(distDir, 'server', 'entry-server.js')).href);

// Rute lain (admin, anabul, halaman QR) mendapat halaman kosong ini, bukan isi beranda, supaya toko tidak
// sempat terlihat sebelum JavaScript berjalan dan halaman privat tidak masuk indeks pencarian.
await fs.writeFile(path.join(distDir, 'app.html'), template.replace('</head>', '<meta name="robots" content="noindex, nofollow"></head>'), 'utf8');

for (const route of publicRoutes) {
  const { html, head } = render(route);

  // Head dan isi #root disisipkan ke template hasil build Vite.
  // Vite membuang komentar placeholder, jadi memakai penanda struktural.
  const page = template
    .replace('</head>', `${head}</head>`)
    .replace(/<div id="root">[\s\S]*?<\/div>/, `<div id="root" data-path="${(base + route).replace(/\/$/, '') || '/'}">${html}</div>`);

  const outFile = route === '/' ? path.join(distDir, 'index.html') : path.join(distDir, route, 'index.html');
  await fs.mkdir(path.dirname(outFile), { recursive: true });
  await fs.writeFile(outFile, page, 'utf8');
  console.log(`prerender ${route} -> ${path.relative(root, outFile)}`);
}

// Build SSR hanya perantara. Tidak perlu ikut dikirim ke hosting.
await fs.rm(path.join(distDir, 'server'), { recursive: true, force: true });

// Vercel menyajikan berkas sesuai letaknya, jadi untuk /mydemo isinya dipindah ke dist/mydemo.
if (base) {
  const tmp = path.join(root, '.dist-base');
  await fs.rm(tmp, { recursive: true, force: true }); // sisa build yang gagal
  await fs.rename(distDir, tmp);
  await fs.mkdir(distDir);
  await fs.rename(tmp, path.join(distDir, base));
  console.log(`dipindah ke dist${base}`);
}
